import {
  PLAYABLE_MAX_COL,
  PLAYABLE_MIN_COL,
  RAIL_TRAIN_LENGTH,
  TILE_SIZE,
  VEHICLE_WRAP_X,
  WORLD_MAX_COL,
  WORLD_MIN_COL,
} from './constants';
import type {
  CollectibleState,
  LaneData,
  LaneProp,
  LaneType,
  PowerUpType,
  PropKind,
  RailState,
  VehicleArchetype,
  VehicleState,
  ZoneId,
} from './types';
import { getZoneInfoForRow } from './zones';

interface VehicleSpec {
  length: number;
  width: number;
  baseSpeed: number;
  colors: number[];
}

export const VEHICLE_SPECS: Record<Exclude<VehicleArchetype, 'tram'>, VehicleSpec> = {
  hatchback: {
    length: 2.5,
    width: 1.36,
    baseSpeed: 6.2,
    colors: [0xff595e, 0x3a86ff, 0x2ec4b6, 0xffca3a, 0xff924c, 0xf1f5f9],
  },
  taxi: {
    length: 2.9,
    width: 1.4,
    baseSpeed: 7.4,
    colors: [0xffbe0b],
  },
  sports: {
    length: 3.1,
    width: 1.44,
    baseSpeed: 10.6,
    colors: [0xe63946, 0x00bbf9, 0x8ac926, 0xff6b35, 0xf8fafc],
  },
  van: {
    length: 3.5,
    width: 1.48,
    baseSpeed: 5.8,
    colors: [0x457b9d, 0xf4f1de, 0x52b788, 0xe76f51],
  },
  bus: {
    length: 6.1,
    width: 1.56,
    baseSpeed: 5.3,
    colors: [0x219ebc, 0x2a9d8f, 0xe76f51],
  },
  semi: {
    length: 7.3,
    width: 1.6,
    baseSpeed: 6.1,
    colors: [0x3d5a80, 0xd62828, 0xe9c46a, 0x2a9d8f],
  },
  police: {
    length: 3.0,
    width: 1.42,
    baseSpeed: 9.6,
    colors: [0x1e293b],
  },
  ambulance: {
    length: 3.7,
    width: 1.5,
    baseSpeed: 9.0,
    colors: [0xf8fafc],
  },
};

const POWERUP_POOL: PowerUpType[] = ['shield', 'magnet', 'slowmo'];

/** Simple deterministic PRNG (Mulberry32) so tests can verify seeded worlds */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class WorldGenerator {
  private rng: () => number;
  private nextVehicleId = 1;
  private nextCollectibleId = 1;
  private pendingRoadCluster = 0;
  private roadClusterSize = 0;
  private roadClusterIndex = 0;
  private lastRoadDir: 1 | -1 = 1;
  private lastSafeOpenCols: number[] = [-1, 0, 1];
  private rowsSincePowerUp = 10;
  private lastPowerUpIdx = 0;
  private lastRailRow = -100;

  constructor(seed?: number) {
    const initSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    this.rng = createRng(initSeed);
  }

  public reset(seed?: number): void {
    const initSeed = seed ?? Math.floor(Math.random() * 0xffffffff);
    this.rng = createRng(initSeed);
    this.nextVehicleId = 1;
    this.nextCollectibleId = 1;
    this.pendingRoadCluster = 0;
    this.roadClusterSize = 0;
    this.roadClusterIndex = 0;
    this.lastRoadDir = this.rng() < 0.5 ? 1 : -1;
    this.lastSafeOpenCols = [-2, -1, 0, 1, 2];
    this.rowsSincePowerUp = 10;
    this.lastPowerUpIdx = 0;
    this.lastRailRow = -100;
  }

  public generateRow(row: number): LaneData {
    const zoneInfo = getZoneInfoForRow(row);
    const { zoneId, zone, tier } = zoneInfo;

    // Scenic starting backyard & welcoming safe start plaza
    if (row <= 1) {
      return this.buildSafeRow(row, 'suburbs', 1, 'median', true);
    }

    // Row 2..3 immediately showcase lively traffic right in front of the Title screen
    if (row === 2 || row === 3) {
      const dir: 1 | -1 = row === 2 ? 1 : -1;
      return this.buildRoadRow(row, zoneId, tier, row - 2, 2, dir, row === 2);
    }
    if (row === 4) {
      return this.buildSafeRow(row, zoneId, tier, 'median', false);
    }

    // Decide next lane type via cluster state machine
    if (this.pendingRoadCluster > 0) {
      const clusterIdx = this.roadClusterIndex++;
      this.pendingRoadCluster--;
      // Alternate directions on avenues; keep paired directions on wide expressways
      let dir: 1 | -1;
      if (zoneId === 'expressway' && this.roadClusterSize >= 3) {
        dir = clusterIdx < Math.ceil(this.roadClusterSize / 2) ? this.lastRoadDir : (this.lastRoadDir === 1 ? -1 : 1);
      } else {
        dir = clusterIdx % 2 === 0 ? this.lastRoadDir : (this.lastRoadDir === 1 ? -1 : 1);
      }
      const isCrosswalk =
        zoneId !== 'expressway' && clusterIdx === 0 && this.rng() < 0.35;
      return this.buildRoadRow(
        row,
        zoneId,
        tier,
        clusterIdx,
        this.roadClusterSize,
        dir,
        isCrosswalk,
      );
    }

    // Decide between City Rail crossing, Road cluster, or Rest Median/Sidewalk
    const canSpawnRail =
      zone.railChance > 0 &&
      row - this.lastRailRow >= 9 &&
      this.rng() < zone.railChance;

    if (canSpawnRail) {
      this.lastRailRow = row;
      return this.buildRailRow(row, zoneId, tier);
    }

    // Insert a rest median/sidewalk before starting the next road cluster (alternating rhythm)
    if (this.roadClusterSize > 0) {
      this.roadClusterSize = 0;
      const safeType: LaneType =
        zoneId === 'suburbs' ? 'median' : zoneId === 'downtown' || zoneId === 'twilight' ? 'sidewalk' : this.rng() < 0.55 ? 'sidewalk' : 'median';
      return this.buildSafeRow(row, zoneId, tier, safeType, false);
    }

    // Start a fresh road cluster
    const span = zone.maxRoadCluster - zone.minRoadCluster + 1;
    const clusterSize = zone.minRoadCluster + Math.floor(this.rng() * span);
    this.roadClusterSize = clusterSize;
    this.roadClusterIndex = 1;
    this.pendingRoadCluster = clusterSize - 1;
    this.lastRoadDir = this.rng() < 0.5 ? 1 : -1;

    const isCrosswalk = zoneId !== 'expressway' && this.rng() < 0.38;
    return this.buildRoadRow(
      row,
      zoneId,
      tier,
      0,
      clusterSize,
      this.lastRoadDir,
      isCrosswalk,
    );
  }

  private buildSafeRow(
    row: number,
    zone: ZoneId,
    tier: number,
    type: 'median' | 'sidewalk',
    isStarter: boolean,
  ): LaneData {
    const props: LaneProp[] = [];
    const blockedCols = new Set<number>();

    // Guarantee at least 3 open passable columns including overlap with previous safe row
    const guaranteedOpen = new Set<number>();
    if (isStarter) {
      for (let c = -3; c <= 3; c++) guaranteedOpen.add(c);
    } else {
      // Carry forward 2 aligned open columns from previous safe row
      const shuffledPrev = [...this.lastSafeOpenCols].sort(() => this.rng() - 0.5);
      for (let i = 0; i < Math.min(2, shuffledPrev.length); i++) {
        guaranteedOpen.add(shuffledPrev[i]);
      }
      // Plus 2 more open columns spread across the playfield
      while (guaranteedOpen.size < 4) {
        const col =
          PLAYABLE_MIN_COL +
          Math.floor(this.rng() * (PLAYABLE_MAX_COL - PLAYABLE_MIN_COL + 1));
        guaranteedOpen.add(col);
      }
    }

    for (let col = WORLD_MIN_COL; col <= WORLD_MAX_COL; col++) {
      const isOuter = col < PLAYABLE_MIN_COL || col > PLAYABLE_MAX_COL;

      // Behind row -2 forms a cozy wooded boundary
      if (row <= -2 && !isOuter) {
        if (this.rng() < 0.72) {
          props.push(this.makeProp(col, this.pickPropKind(zone, type, true), true));
          blockedCols.add(col);
        }
        continue;
      }

      if (isOuter) {
        const isEdgeBorder =
          col === PLAYABLE_MIN_COL - 1 || col === PLAYABLE_MAX_COL + 1;
        // Always frame the playable border; keep far flanks light for 60FPS mobile perf
        if (isEdgeBorder || this.rng() < 0.42) {
          props.push(this.makeProp(col, this.pickPropKind(zone, type, true), true));
          blockedCols.add(col);
        }
        continue;
      }

      if (guaranteedOpen.has(col)) continue;

      const obstacleChance = isStarter ? 0.16 : type === 'sidewalk' ? 0.24 : 0.28;
      if (this.rng() < obstacleChance) {
        const kind = this.pickPropKind(zone, type, false);
        const blocking = kind !== 'bush';
        props.push(this.makeProp(col, kind, blocking));
        if (blocking) blockedCols.add(col);
      }
    }

    // Track open cols for next safe row continuity
    const openCols: number[] = [];
    for (let c = PLAYABLE_MIN_COL; c <= PLAYABLE_MAX_COL; c++) {
      if (!blockedCols.has(c)) openCols.push(c);
    }
    this.lastSafeOpenCols = openCols.length > 0 ? openCols : [0];

    const collectibles = isStarter
      ? []
      : this.spawnCollectiblesForRow(row, openCols, false);

    return {
      row,
      zone,
      tier,
      type,
      isCrosswalk: false,
      isHighway: false,
      roadGroupIndex: 0,
      roadGroupSize: 0,
      direction: 1,
      speed: 0,
      props,
      blockedCols,
      vehicles: [],
      collectibles,
      rail: null,
    };
  }

  private buildRoadRow(
    row: number,
    zoneId: ZoneId,
    tier: number,
    groupIndex: number,
    groupSize: number,
    direction: 1 | -1,
    isCrosswalk: boolean,
  ): LaneData {
    const zone = getZoneInfoForRow(row).zone;
    const archetype = this.pickVehicleArchetype(zone.vehicleWeights);
    const spec = VEHICLE_SPECS[archetype];

    // Escalate smoothly with tier while keeping cap readable & fair
    const tierBoost = 1 + Math.min(0.65, (tier - 1) * 0.14);
    const speedJitter = 0.88 + this.rng() * 0.28;
    const speed = spec.baseSpeed * zone.speedMultiplier * tierBoost * speedJitter;

    const vehicles = this.populateFairTraffic(archetype, spec, speed, direction);

    // Optional construction cones / parked curb props on outer flanks or occasional single curb cone
    const props: LaneProp[] = [];
    const blockedCols = new Set<number>();

    // Streetlamps & signs along outer edges of downtown/twilight roads
    if (zoneId === 'downtown' || zoneId === 'twilight') {
      if (groupIndex === 0) {
        props.push(this.makeProp(PLAYABLE_MIN_COL - 1, 'lamp', true));
        props.push(this.makeProp(PLAYABLE_MAX_COL + 1, 'lamp', true));
        if (zoneId === 'twilight') {
          props.push(this.makeProp(PLAYABLE_MIN_COL - 3, 'neonSign', true));
          props.push(this.makeProp(PLAYABLE_MAX_COL + 3, 'neonSign', true));
        }
      }
    } else if (zoneId === 'expressway' && groupIndex === 0 && this.rng() < 0.45) {
      // Expressway construction cones on outer shoulder
      props.push(this.makeProp(PLAYABLE_MIN_COL - 1, 'cone', true));
      props.push(this.makeProp(PLAYABLE_MAX_COL + 1, 'cone', true));
    }

    const openCols: number[] = [];
    for (let c = PLAYABLE_MIN_COL; c <= PLAYABLE_MAX_COL; c++) {
      if (!blockedCols.has(c)) openCols.push(c);
    }

    const collectibles =
      row <= 3 ? [] : this.spawnCollectiblesForRow(row, openCols, true);

    return {
      row,
      zone: zoneId,
      tier,
      type: 'road',
      isCrosswalk,
      isHighway: zoneId === 'expressway' || groupSize >= 3,
      roadGroupIndex: groupIndex,
      roadGroupSize: groupSize,
      direction,
      speed,
      props,
      blockedCols,
      vehicles,
      collectibles,
      rail: null,
    };
  }

  private buildRailRow(row: number, zoneId: ZoneId, tier: number): LaneData {
    const direction: 1 | -1 = this.rng() < 0.5 ? 1 : -1;
    const initialCooldown = 2.5 + this.rng() * 3.8;
    const startTrainX = -direction * (VEHICLE_WRAP_X + RAIL_TRAIN_LENGTH);
    const rail: RailState = {
      cooldown: initialCooldown,
      warningTimer: 0,
      active: false,
      direction,
      trainX: startTrainX,
      prevTrainX: startTrainX,
      bellAccumulator: 0,
      nearMissAwarded: false,
    };

    const openCols: number[] = [];
    for (let c = PLAYABLE_MIN_COL; c <= PLAYABLE_MAX_COL; c++) openCols.push(c);

    // Rewarding Golden Corn right on the tracks!
    const collectibles = this.spawnCollectiblesForRow(row, openCols, true);

    return {
      row,
      zone: zoneId,
      tier,
      type: 'rail',
      isCrosswalk: false,
      isHighway: false,
      roadGroupIndex: 0,
      roadGroupSize: 0,
      direction,
      speed: 0,
      props: [],
      blockedCols: new Set<number>(),
      vehicles: [],
      collectibles,
      rail,
    };
  }

  /**
   * Mathematically guarantees every lane has human-crossable gaps even at high tiers.
   */
  private populateFairTraffic(
    archetype: Exclude<VehicleArchetype, 'tram'>,
    spec: VehicleSpec,
    speed: number,
    direction: 1 | -1,
  ): VehicleState[] {
    const span = VEHICLE_WRAP_X * 2;
    const minSafeGap = Math.max(4.6, speed * 0.56 + 1.9);
    const maxExtraGap = archetype === 'bus' || archetype === 'semi' ? 8.5 : 6.2;

    const vehicles: VehicleState[] = [];
    let cursor = -VEHICLE_WRAP_X + this.rng() * 5.0;

    while (vehicles.length < 6) {
      const gap = minSafeGap + this.rng() * maxExtraGap;
      const nextCenter = cursor + spec.length * 0.5;
      const tailLimit = VEHICLE_WRAP_X - minSafeGap - spec.length * 0.5;

      // Ensure wrap-around gap between last vehicle and first vehicle stays >= minSafeGap
      if (vehicles.length > 0 && nextCenter > tailLimit) {
        break;
      }

      const colorHex =
        spec.colors[Math.floor(this.rng() * spec.colors.length)];

      vehicles.push({
        id: this.nextVehicleId++,
        archetype,
        x: nextCenter,
        prevX: nextCenter,
        length: spec.length,
        width: spec.width,
        speed,
        direction,
        colorHex,
        nearMissAwarded: false,
        honked: false,
        brakingTimer: 0,
        brakingDuration: 0.85,
        wheelAngle: this.rng() * Math.PI * 2,
        bobPhase: this.rng() * Math.PI * 2,
      });

      cursor = nextCenter + spec.length * 0.5 + gap;
      if (cursor > span - VEHICLE_WRAP_X) break;
    }

    // Guarantee at least one vehicle per road row
    if (vehicles.length === 0) {
      const x = (this.rng() - 0.5) * 20;
      vehicles.push({
        id: this.nextVehicleId++,
        archetype,
        x,
        prevX: x,
        length: spec.length,
        width: spec.width,
        speed,
        direction,
        colorHex: spec.colors[0],
        nearMissAwarded: false,
        honked: false,
        brakingTimer: 0,
        brakingDuration: 0.85,
        wheelAngle: 0,
        bobPhase: 0,
      });
    }

    return vehicles;
  }

  private spawnCollectiblesForRow(
    row: number,
    openCols: number[],
    isRiskyLane: boolean,
  ): CollectibleState[] {
    if (openCols.length === 0) return [];
    const result: CollectibleState[] = [];
    this.rowsSincePowerUp++;

    const z = -row * TILE_SIZE;

    // Periodic power-up on enticing mid-field risky lanes
    if (isRiskyLane && this.rowsSincePowerUp >= 24 && this.rng() < 0.35) {
      const midCols = openCols.filter((c) => Math.abs(c) <= 4);
      const col =
        midCols.length > 0
          ? midCols[Math.floor(this.rng() * midCols.length)]
          : openCols[Math.floor(this.rng() * openCols.length)];
      const powerType = POWERUP_POOL[this.lastPowerUpIdx % POWERUP_POOL.length];
      this.lastPowerUpIdx++;
      this.rowsSincePowerUp = 0;

      result.push({
        id: this.nextCollectibleId++,
        kind: powerType,
        col,
        x: col * TILE_SIZE,
        z,
        collected: false,
        magnetized: false,
      });
      return result;
    }

    // Golden Corn spawns
    const cornChance = isRiskyLane ? 0.36 : 0.22;
    if (this.rng() < cornChance) {
      const col = openCols[Math.floor(this.rng() * openCols.length)];
      result.push({
        id: this.nextCollectibleId++,
        kind: 'corn',
        col,
        x: col * TILE_SIZE,
        z,
        collected: false,
        magnetized: false,
      });
    }

    return result;
  }

  private pickVehicleArchetype(
    weights: Array<{ archetype: VehicleArchetype; weight: number }>,
  ): Exclude<VehicleArchetype, 'tram'> {
    let total = 0;
    for (const item of weights) total += item.weight;
    let roll = this.rng() * total;
    for (const item of weights) {
      roll -= item.weight;
      if (roll <= 0 && item.archetype !== 'tram') {
        return item.archetype;
      }
    }
    return 'hatchback';
  }

  private pickPropKind(
    zone: ZoneId,
    type: 'median' | 'sidewalk',
    isOuter: boolean,
  ): PropKind {
    if (isOuter) {
      if (zone === 'suburbs') {
        return this.rng() < 0.55 ? 'tree' : this.rng() < 0.7 ? 'pine' : 'fence';
      }
      if (zone === 'downtown') {
        return this.rng() < 0.4 ? 'awning' : this.rng() < 0.7 ? 'lamp' : 'tree';
      }
      if (zone === 'twilight') {
        return this.rng() < 0.5 ? 'neonSign' : this.rng() < 0.8 ? 'lamp' : 'awning';
      }
      return this.rng() < 0.5 ? 'pine' : 'barrier';
    }

    if (type === 'median') {
      if (zone === 'expressway') {
        return this.rng() < 0.45 ? 'cone' : this.rng() < 0.75 ? 'barrier' : 'bush';
      }
      const r = this.rng();
      if (r < 0.45) return 'tree';
      if (r < 0.72) return 'pine';
      if (r < 0.9) return 'bush';
      return 'lamp';
    }

    // Sidewalk props
    const r = this.rng();
    if (r < 0.24) return 'bench';
    if (r < 0.45) return 'lamp';
    if (r < 0.64) return 'hydrant';
    if (r < 0.8) return 'cone';
    return 'parkedCar';
  }

  private makeProp(col: number, kind: PropKind, blocking: boolean): LaneProp {
    return {
      col,
      kind,
      blocking,
      colorIndex: Math.floor(this.rng() * 4),
      rotationY: Math.floor(this.rng() * 4) * (Math.PI / 2),
    };
  }
}
