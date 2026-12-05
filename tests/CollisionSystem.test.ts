import { describe, expect, it } from 'vitest';
import { evaluateCollisions } from '../src/game/CollisionSystem';
import { TILE_SIZE } from '../src/game/constants';
import type { ActivePowerUps, LaneData } from '../src/game/types';

function makeRoadLane(row: number, vehicleX: number, dir: 1 | -1 = 1): LaneData {
  return {
    row,
    zone: 'suburbs',
    tier: 1,
    type: 'road',
    isCrosswalk: false,
    isHighway: false,
    roadGroupIndex: 0,
    roadGroupSize: 1,
    direction: dir,
    speed: 8,
    props: [],
    blockedCols: new Set(),
    vehicles: [
      {
        id: 1,
        archetype: 'hatchback',
        x: vehicleX,
        length: 2.6,
        width: 1.4,
        speed: 8,
        direction: dir,
        colorHex: 0xff595e,
        nearMissAwarded: false,
        honked: false,
        brakingTimer: 0,
        wheelAngle: 0,
        bobPhase: 0,
      },
    ],
    collectibles: [],
    rail: null,
  };
}

function defaultPowerUps(): ActivePowerUps {
  return { shield: false, magnetTimer: 0, slowmoTimer: 0, invulnTimer: 0 };
}

describe('CollisionSystem', () => {
  it('detects direct bumper hit as pancake crash', () => {
    const lanes = new Map<number, LaneData>();
    const lane = makeRoadLane(3, -1.0, 1);
    lanes.set(3, lane);

    const out = evaluateCollisions(
      { x: 0.2, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );

    expect(out.hit).toBe(true);
    expect(out.crashKind).toBe('pancake');
    expect(out.hitVehicle?.id).toBe(1);
    expect(lane.vehicles[0].brakingTimer).toBeGreaterThan(0);
  });

  it('absorbs impact cleanly when Feather Shield is active', () => {
    const lanes = new Map<number, LaneData>();
    lanes.set(3, makeRoadLane(3, 0, 1));
    const powerUps = { ...defaultPowerUps(), shield: true };

    const out = evaluateCollisions(
      { x: 0, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      powerUps,
      1 / 60,
    );

    expect(out.hit).toBe(false);
    expect(out.shieldConsumed).toBe(true);
  });

  it('awards a near-miss once per vehicle pass when barely dodging a car', () => {
    const lanes = new Map<number, LaneData>();
    const lane = makeRoadLane(3, 2.2, 1);
    lanes.set(3, lane);

    const first = evaluateCollisions(
      { x: 0, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(first.hit).toBe(false);
    expect(first.nearMissCount).toBe(1);

    // Subsequent frame should not double-award the same vehicle pass
    const second = evaluateCollisions(
      { x: 0, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(second.nearMissCount).toBe(0);
  });

  it('pulls nearby Golden Corn toward chicken when Magnet power-up is active', () => {
    const lanes = new Map<number, LaneData>();
    const lane = makeRoadLane(2, 20, 1);
    lane.collectibles.push({
      id: 99,
      kind: 'corn',
      col: 2,
      x: 4.0,
      z: -2 * TILE_SIZE,
      collected: false,
      magnetized: false,
    });
    lanes.set(2, lane);

    const powerUps = { ...defaultPowerUps(), magnetTimer: 5.0 };
    evaluateCollisions(
      { x: 0, z: -2 * TILE_SIZE, row: 2, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      powerUps,
      0.1,
    );

    expect(lane.collectibles[0].magnetized).toBe(true);
    expect(lane.collectibles[0].x).toBeLessThan(4.0);
  });
});
