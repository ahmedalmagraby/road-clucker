import { describe, expect, it } from 'vitest';
import { evaluateCollisions } from '../src/game/CollisionSystem';
import { RAIL_TRAIN_LENGTH, TILE_SIZE } from '../src/game/constants';
import type { ActivePowerUps, LaneData } from '../src/game/types';

function makeRoadLane(
  row: number,
  vehicleX: number,
  dir: 1 | -1 = 1,
  prevX = vehicleX,
): LaneData {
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
        prevX,
        length: 2.6,
        width: 1.4,
        speed: 8,
        direction: dir,
        colorHex: 0xff595e,
        nearMissAwarded: false,
        honked: false,
        brakingTimer: 0,
        brakingDuration: 0.85,
        wheelAngle: 0,
        bobPhase: 0,
      },
    ],
    collectibles: [],
    rail: null,
  };
}

function makeRailLane(row: number, trainX: number, prevTrainX = trainX): LaneData {
  return {
    row,
    zone: 'downtown',
    tier: 1,
    type: 'rail',
    isCrosswalk: false,
    isHighway: false,
    roadGroupIndex: 0,
    roadGroupSize: 0,
    direction: 1,
    speed: 0,
    props: [],
    blockedCols: new Set(),
    vehicles: [],
    collectibles: [],
    rail: {
      cooldown: 0,
      warningTimer: 0,
      active: true,
      direction: 1,
      trainX,
      prevTrainX,
      bellAccumulator: 0,
      nearMissAwarded: false,
    },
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

  it('catches high-speed tunneling via swept collision check', () => {
    const lanes = new Map<number, LaneData>();
    // Vehicle moved rapidly from x = -4.0 to x = +4.0 in a single tick right across x = 0
    const lane = makeRoadLane(3, 4.0, 1, -4.0);
    lanes.set(3, lane);

    const out = evaluateCollisions(
      {
        x: 0,
        prevX: 0,
        z: -3 * TILE_SIZE,
        prevZ: -3 * TILE_SIZE,
        row: 3,
        col: 0,
        isHopping: false,
        hopProgress: 0,
      },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );

    expect(out.hit).toBe(true);
  });

  it('keeps Express Tram Z-hurtbox strictly inside the track tile without clipping adjacent safe sidewalks', () => {
    const lanes = new Map<number, LaneData>();
    lanes.set(10, makeRailLane(10, 0));

    // Chicken is still on the previous safe tile side of the curb (dz = 1.05 > 1.0)
    const safeOut = evaluateCollisions(
      {
        x: 0,
        z: -10 * TILE_SIZE + 1.05,
        row: 9,
        col: 0,
        isHopping: true,
        hopProgress: 0.2,
      },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(safeOut.hit).toBe(false);

    // Inside the rail track itself (dz = 0.2), tram hits cleanly
    const hitOut = evaluateCollisions(
      {
        x: RAIL_TRAIN_LENGTH * 0.25,
        z: -10 * TILE_SIZE + 0.2,
        row: 10,
        col: 0,
        isHopping: false,
        hopProgress: 0,
      },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(hitOut.hit).toBe(true);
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

  it('does NOT award a near-miss for an approaching car heading into the chicken, and DOES award once when cleared behind', () => {
    const lanes = new Map<number, LaneData>();
    // Car at x = -2.2 moving +1 toward chicken at x = 0 (approaching!)
    lanes.set(3, makeRoadLane(3, -2.2, 1));

    const approaching = evaluateCollisions(
      { x: 0, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(approaching.hit).toBe(false);
    expect(approaching.nearMissCount).toBe(0);

    // Car has now safely passed past x = +2.2 moving +1 away from chicken at x = 0!
    lanes.set(3, makeRoadLane(3, 2.2, 1));
    const passed = evaluateCollisions(
      { x: 0, z: -3 * TILE_SIZE, row: 3, col: 0, isHopping: false, hopProgress: 0 },
      lanes,
      defaultPowerUps(),
      1 / 60,
    );
    expect(passed.hit).toBe(false);
    expect(passed.nearMissCount).toBe(1);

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
