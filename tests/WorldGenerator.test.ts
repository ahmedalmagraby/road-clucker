import { describe, expect, it } from 'vitest';
import {
  PLAYABLE_MAX_COL,
  PLAYABLE_MIN_COL,
  VEHICLE_WRAP_X,
  ZONE_LENGTH_ROWS,
} from '../src/game/constants';
import { WorldGenerator } from '../src/game/WorldGenerator';
import { getZoneInfoForRow } from '../src/game/zones';

describe('WorldGenerator', () => {
  it('generates a safe starter plaza around row 0', () => {
    const gen = new WorldGenerator(42);
    const row0 = gen.generateRow(0);
    expect(row0.type).toBe('median');
    expect(row0.zone).toBe('suburbs');
    expect(row0.blockedCols.has(0)).toBe(false);
    expect(row0.blockedCols.has(-1)).toBe(false);
    expect(row0.blockedCols.has(1)).toBe(false);
  });

  it('transitions cleanly through all 4 urban zones and loops into Tier 2', () => {
    expect(getZoneInfoForRow(0).zoneId).toBe('suburbs');
    expect(getZoneInfoForRow(ZONE_LENGTH_ROWS).zoneId).toBe('downtown');
    expect(getZoneInfoForRow(ZONE_LENGTH_ROWS * 2).zoneId).toBe('expressway');
    expect(getZoneInfoForRow(ZONE_LENGTH_ROWS * 3).zoneId).toBe('twilight');

    const loopInfo = getZoneInfoForRow(ZONE_LENGTH_ROWS * 4);
    expect(loopInfo.zoneId).toBe('suburbs');
    expect(loopInfo.tier).toBe(2);
  });

  it('guarantees multiple open passable columns on every safe median and sidewalk', () => {
    const gen = new WorldGenerator(1337);
    for (let r = -2; r < 140; r++) {
      const lane = gen.generateRow(r);
      if (lane.type === 'median' || lane.type === 'sidewalk') {
        let openCount = 0;
        for (let c = PLAYABLE_MIN_COL; c <= PLAYABLE_MAX_COL; c++) {
          if (!lane.blockedCols.has(c)) openCount++;
        }
        if (r >= 0) {
          expect(openCount).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });

  it('enforces fair human-crossable vehicle gaps on every road lane including wrap boundary', () => {
    const gen = new WorldGenerator(2026);
    const span = VEHICLE_WRAP_X * 2;

    for (let r = 0; r < 160; r++) {
      const lane = gen.generateRow(r);
      if (lane.type !== 'road') continue;
      expect(lane.vehicles.length).toBeGreaterThanOrEqual(1);

      const sorted = [...lane.vehicles].sort((a, b) => a.x - b.x);
      for (let i = 0; i < sorted.length; i++) {
        const cur = sorted[i];
        const next = sorted[(i + 1) % sorted.length];
        const centerDist =
          i === sorted.length - 1 ? next.x + span - cur.x : next.x - cur.x;
        const edgeGap = centerDist - cur.length * 0.5 - next.length * 0.5;
        expect(edgeGap).toBeGreaterThanOrEqual(4.0);
      }
    }
  });

  it('spawns city rail crossings in downtown/expressway/twilight zones with proper spacing', () => {
    const gen = new WorldGenerator(9001);
    const railRows: number[] = [];
    for (let r = 0; r < 220; r++) {
      const lane = gen.generateRow(r);
      if (lane.type === 'rail') {
        expect(lane.rail).not.toBeNull();
        railRows.push(r);
      }
    }
    expect(railRows.length).toBeGreaterThan(0);
    for (let i = 1; i < railRows.length; i++) {
      expect(railRows[i] - railRows[i - 1]).toBeGreaterThanOrEqual(9);
    }
  });
});
