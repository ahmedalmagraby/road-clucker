import {
  CHICKEN_HALF_DEPTH,
  CHICKEN_HALF_WIDTH,
  MAGNET_RADIUS,
  NEAR_MISS_MARGIN_X,
  RAIL_TRAIN_LENGTH,
  TILE_SIZE,
} from './constants';
import type {
  ActivePowerUps,
  CollectibleState,
  CrashKind,
  LaneData,
  PowerUpType,
  VehicleState,
} from './types';

export interface PlayerSnapshot {
  x: number;
  z: number;
  prevX?: number;
  prevZ?: number;
  row: number;
  col: number;
  isHopping: boolean;
  hopProgress: number;
  hopStartRow?: number;
}

export interface CollisionOutcome {
  hit: boolean;
  crashKind: CrashKind | null;
  hitVehicle: VehicleState | null;
  hitRow: number;
  hitVelocityX: number;
  shieldConsumed: boolean;
  nearMissCount: number;
  nearMissPosition: { x: number; z: number } | null;
  collectedCorn: CollectibleState[];
  collectedPowerUps: Array<{ type: PowerUpType; x: number; z: number }>;
  honkVehicles: VehicleState[];
}

/**
 * 1D swept interval overlap test between a moving point and a moving half-extent
 * interval over t ∈ [0, 1]. Prevents fast cars/trams from tunneling through
 * the chicken between 60Hz ticks.
 */
function sweptIntervalOverlap(
  p0: number,
  p1: number,
  c0: number,
  c1: number,
  combinedHalfExtent: number,
): boolean {
  const rel0 = p0 - c0;
  const rel1 = p1 - c1;
  const minRel = Math.min(rel0, rel1);
  const maxRel = Math.max(rel0, rel1);
  return maxRel >= -combinedHalfExtent && minRel <= combinedHalfExtent;
}

/**
 * Evaluates swept vehicle/train impacts, fair skill-based near-misses,
 * shield saves, proximity honks, and corn/power-up pickups against active lanes.
 */
export function evaluateCollisions(
  player: PlayerSnapshot,
  lanes: Map<number, LaneData>,
  powerUps: ActivePowerUps,
  dt: number,
): CollisionOutcome {
  const outcome: CollisionOutcome = {
    hit: false,
    crashKind: null,
    hitVehicle: null,
    hitRow: player.row,
    hitVelocityX: 0,
    shieldConsumed: false,
    nearMissCount: 0,
    nearMissPosition: null,
    collectedCorn: [],
    collectedPowerUps: [],
    honkVehicles: [],
  };

  const prevX = player.prevX ?? player.x;
  const prevZ = player.prevZ ?? player.z;
  const canBeHit = powerUps.invulnTimer <= 0;

  const minRow = player.row - 3;
  const maxRow = player.row + 3;

  for (let r = minRow; r <= maxRow; r++) {
    const lane = lanes.get(r);
    if (!lane) continue;

    const laneZ = -lane.row * TILE_SIZE;
    const dz = Math.abs(player.z - laneZ);
    const prevDz = Math.abs(prevZ - laneZ);
    const minDz = Math.min(dz, prevDz);

    // 1. Collectibles & Magnet Attraction
    for (const item of lane.collectibles) {
      if (item.collected) continue;

      const dx = player.x - item.x;
      const distZ = player.z - item.z;
      const distSq = dx * dx + distZ * distZ;

      if (
        item.kind === 'corn' &&
        powerUps.magnetTimer > 0 &&
        distSq < MAGNET_RADIUS * MAGNET_RADIUS
      ) {
        item.magnetized = true;
        const dist = Math.max(0.001, Math.sqrt(distSq));
        const pullSpeed = 16.5;
        item.x += (dx / dist) * pullSpeed * dt;
        item.z += (distZ / dist) * pullSpeed * dt;
      }

      const pdx = player.x - item.x;
      const pdz = player.z - item.z;
      if (pdx * pdx + pdz * pdz <= 0.94 * 0.94) {
        item.collected = true;
        if (item.kind === 'corn') {
          outcome.collectedCorn.push(item);
        } else {
          outcome.collectedPowerUps.push({
            type: item.kind,
            x: item.x,
            z: item.z,
          });
        }
      }
    }

    // 2. Road Vehicle Swept Collision & Fair Near-Misses
    if (lane.type === 'road' && minDz < 1.35) {
      for (const v of lane.vehicles) {
        const halfLen = v.length * 0.5;
        const halfW = v.width * 0.5;
        const vPrevX = Math.abs(v.x - v.prevX) < 10 ? v.prevX : v.x;

        // Proximity honk when vehicle rapidly approaches chicken in same lane
        const signedAhead = (player.x - v.x) * v.direction;
        if (
          !v.honked &&
          dz < 0.72 &&
          signedAhead > halfLen + 1.5 &&
          signedAhead < halfLen + 6.5
        ) {
          v.honked = true;
          outcome.honkVehicles.push(v);
        }

        const hitHalfZ = halfW * 0.62 + CHICKEN_HALF_DEPTH; // <= 0.916 (< 1.0 tile half!)
        const overlapZ = sweptIntervalOverlap(
          prevZ,
          player.z,
          laneZ,
          laneZ,
          hitHalfZ,
        );
        const overlapX = sweptIntervalOverlap(
          prevX,
          player.x,
          vPrevX,
          v.x,
          halfLen + CHICKEN_HALF_WIDTH,
        );

        if (overlapX && overlapZ) {
          if (!canBeHit) continue;

          if (powerUps.shield) {
            outcome.shieldConsumed = true;
            outcome.hitVehicle = v;
            outcome.hitRow = lane.row;
            outcome.hitVelocityX = v.direction * v.speed;
            v.brakingTimer = 0.65;
            v.brakingDuration = 0.65;
            return outcome;
          }

          // Accurate Pancake vs. Tumble classification:
          // Direct run-over when struck squarely inside the lane band by the vehicle's front/body;
          // Side clip / tumble when clipped at the outer corner or hopping laterally into flank.
          const struckFrontHalf = signedAhead > -halfLen * 0.2;
          const isDirectRunOver = dz < halfW * 0.54 && struckFrontHalf;

          outcome.hit = true;
          outcome.crashKind = isDirectRunOver ? 'pancake' : 'tumble';
          outcome.hitVehicle = v;
          outcome.hitRow = lane.row;
          outcome.hitVelocityX = v.direction * v.speed;
          v.brakingTimer = 0.85;
          v.brakingDuration = 0.85;
          return outcome;
        }

        // Fair Skill-Based Near-Miss:
        // NEVER triggers for an approaching car heading straight into the chicken's lane!
        // Triggers ONLY when:
        //  (A) The vehicle's rear bumper has safely cleared past the chicken in the same lane, OR
        //  (B) The chicken just hopped off this car's lane right in front of its nose!
        if (!v.nearMissAwarded && v.speed > 0.5) {
          const clearedBehind =
            dz < hitHalfZ + 0.15 &&
            signedAhead < -(halfLen + CHICKEN_HALF_WIDTH * 0.6) &&
            signedAhead > -(halfLen + CHICKEN_HALF_WIDTH + NEAR_MISS_MARGIN_X);

          const escapedInFront =
            player.isHopping &&
            player.hopStartRow === lane.row &&
            dz >= hitHalfZ &&
            dz < 1.32 &&
            signedAhead > -halfLen * 0.4 &&
            signedAhead < halfLen + CHICKEN_HALF_WIDTH + NEAR_MISS_MARGIN_X;

          if (clearedBehind || escapedInFront) {
            v.nearMissAwarded = true;
            outcome.nearMissCount++;
            outcome.nearMissPosition = { x: player.x, z: player.z };
          }
        }
      }
    }

    // 3. Express Light-Rail Tram Swept Collision & Near-Miss
    if (lane.type === 'rail' && lane.rail && lane.rail.active && minDz < 1.35) {
      const rState = lane.rail;
      const halfLen = RAIL_TRAIN_LENGTH * 0.5;
      // Strictly < TILE_SIZE * 0.5 (1.0) so adjacent safe sidewalks are NEVER clipped!
      const tramHitHalfZ = 0.48 + CHICKEN_HALF_DEPTH; // 0.90
      const tPrevX =
        Math.abs(rState.trainX - rState.prevTrainX) < 12
          ? rState.prevTrainX
          : rState.trainX;

      const overlapZ = sweptIntervalOverlap(
        prevZ,
        player.z,
        laneZ,
        laneZ,
        tramHitHalfZ,
      );
      const overlapX = sweptIntervalOverlap(
        prevX,
        player.x,
        tPrevX,
        rState.trainX,
        halfLen + CHICKEN_HALF_WIDTH,
      );

      if (overlapX && overlapZ) {
        if (!canBeHit) continue;
        if (powerUps.shield) {
          outcome.shieldConsumed = true;
          outcome.hitRow = lane.row;
          outcome.hitVelocityX = rState.direction * 22;
          return outcome;
        }
        outcome.hit = true;
        outcome.crashKind = 'tumble';
        outcome.hitRow = lane.row;
        outcome.hitVelocityX = rState.direction * 26;
        return outcome;
      }

      const signedAhead = (player.x - rState.trainX) * rState.direction;
      const escapedTrain =
        player.isHopping &&
        player.hopStartRow === lane.row &&
        dz >= tramHitHalfZ &&
        dz < 1.35 &&
        Math.abs(signedAhead) < halfLen + 2.6;

      if (!rState.nearMissAwarded && escapedTrain) {
        rState.nearMissAwarded = true;
        outcome.nearMissCount++;
        outcome.nearMissPosition = { x: player.x, z: player.z };
      }
    }
  }

  return outcome;
}
