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
  row: number;
  col: number;
  isHopping: boolean;
  hopProgress: number;
}

export interface CollisionOutcome {
  hit: boolean;
  crashKind: CrashKind | null;
  hitVehicle: VehicleState | null;
  hitVelocityX: number;
  shieldConsumed: boolean;
  nearMissCount: number;
  nearMissPosition: { x: number; z: number } | null;
  collectedCorn: CollectibleState[];
  collectedPowerUps: Array<{ type: PowerUpType; x: number; z: number }>;
  honkVehicles: VehicleState[];
}

/**
 * Evaluates vehicle/train impacts, near-miss envelopes, shield saves,
 * proximity honks, and corn/power-up pickups against active lanes.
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
    hitVelocityX: 0,
    shieldConsumed: false,
    nearMissCount: 0,
    nearMissPosition: null,
    collectedCorn: [],
    collectedPowerUps: [],
    honkVehicles: [],
  };

  const canBeHit = powerUps.invulnTimer <= 0;

  // Check current row plus adjacent rows (for mid-hop overlap & magnet pull)
  const minRow = player.row - 3;
  const maxRow = player.row + 3;

  for (let r = minRow; r <= maxRow; r++) {
    const lane = lanes.get(r);
    if (!lane) continue;

    const laneZ = -lane.row * TILE_SIZE;
    const dz = Math.abs(player.z - laneZ);

    // 1. Collectibles & Magnet Attraction
    for (const item of lane.collectibles) {
      if (item.collected) continue;

      const dx = player.x - item.x;
      const distZ = player.z - item.z;
      const distSq = dx * dx + distZ * distZ;

      if (item.kind === 'corn' && powerUps.magnetTimer > 0 && distSq < MAGNET_RADIUS * MAGNET_RADIUS) {
        item.magnetized = true;
        const dist = Math.max(0.001, Math.sqrt(distSq));
        const pullSpeed = 16.0;
        item.x += (dx / dist) * pullSpeed * dt;
        item.z += (distZ / dist) * pullSpeed * dt;
      }

      const pdx = player.x - item.x;
      const pdz = player.z - item.z;
      if (pdx * pdx + pdz * pdz <= 0.92 * 0.92) {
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

    // 2. Road Vehicle Collision & Near-Misses
    if (lane.type === 'road' && dz < 1.1) {
      for (const v of lane.vehicles) {
        const halfLen = v.length * 0.5;
        const halfW = v.width * 0.5;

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

        const overlapX = Math.abs(player.x - v.x) < halfLen + CHICKEN_HALF_WIDTH;
        const overlapZ = dz < halfW * 0.65 + CHICKEN_HALF_DEPTH;

        if (overlapX && overlapZ) {
          if (!canBeHit) continue;

          if (powerUps.shield) {
            outcome.shieldConsumed = true;
            outcome.hitVehicle = v;
            outcome.hitVelocityX = v.direction * v.speed;
            v.brakingTimer = 0.6;
            return outcome;
          }

          // Classify Direct Bumper Hit vs. Side Clip
          const frontEdge = v.x + v.direction * halfLen;
          const distToFront = Math.abs(player.x - frontEdge);
          const isDirectRunOver = distToFront < halfLen * 0.65 && dz < halfW * 0.52;

          outcome.hit = true;
          outcome.crashKind = isDirectRunOver ? 'pancake' : 'tumble';
          outcome.hitVehicle = v;
          outcome.hitVelocityX = v.direction * v.speed;
          v.brakingTimer = 0.85;
          return outcome;
        }

        // Near-Miss check: chicken barely dodged past bumper or escaped lane
        const inNearMissX =
          Math.abs(player.x - v.x) < halfLen + CHICKEN_HALF_WIDTH + NEAR_MISS_MARGIN_X;
        const inNearMissZ = dz < halfW + CHICKEN_HALF_DEPTH + 0.35;
        if (!v.nearMissAwarded && inNearMissX && inNearMissZ && v.speed > 0.5) {
          v.nearMissAwarded = true;
          outcome.nearMissCount++;
          outcome.nearMissPosition = { x: player.x, z: player.z };
        }
      }
    }

    // 3. Express Light-Rail Tram Collision & Near-Miss
    if (lane.type === 'rail' && lane.rail && lane.rail.active && dz < 1.15) {
      const halfLen = RAIL_TRAIN_LENGTH * 0.5;
      const overlapX = Math.abs(player.x - lane.rail.trainX) < halfLen + CHICKEN_HALF_WIDTH;
      const overlapZ = dz < 0.72 + CHICKEN_HALF_DEPTH;

      if (overlapX && overlapZ) {
        if (!canBeHit) continue;
        if (powerUps.shield) {
          outcome.shieldConsumed = true;
          outcome.hitVelocityX = lane.rail.direction * 22;
          return outcome;
        }
        outcome.hit = true;
        outcome.crashKind = 'tumble';
        outcome.hitVelocityX = lane.rail.direction * 26;
        return outcome;
      }

      const inNearMissX =
        Math.abs(player.x - lane.rail.trainX) < halfLen + CHICKEN_HALF_WIDTH + 2.4;
      if (!lane.rail.nearMissAwarded && inNearMissX && dz < 1.35) {
        lane.rail.nearMissAwarded = true;
        outcome.nearMissCount++;
        outcome.nearMissPosition = { x: player.x, z: player.z };
      }
    }
  }

  return outcome;
}
