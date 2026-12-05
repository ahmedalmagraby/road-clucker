import { ZONE_LENGTH_ROWS } from './constants';
import type { VehicleArchetype, ZoneId } from './types';

export interface ZonePalette {
  id: ZoneId;
  name: string;
  shortLabel: string;
  skyHex: number;
  fogHex: number;
  sunHex: number;
  sunIntensity: number;
  hemiSkyHex: number;
  hemiGroundHex: number;
  hemiIntensity: number;
  sunOffset: [number, number, number];
  /** 0 = bright midday, 1 = deep twilight where headlights & lamps glow vividly */
  duskFactor: number;
  roadHex: number;
  medianHex: number;
  sidewalkHex: number;
  minRoadCluster: number;
  maxRoadCluster: number;
  railChance: number;
  speedMultiplier: number;
  vehicleWeights: Array<{ archetype: VehicleArchetype; weight: number }>;
}

export const ZONE_ORDER: ZoneId[] = [
  'suburbs',
  'downtown',
  'expressway',
  'twilight',
];

export const ZONES: Record<ZoneId, ZonePalette> = {
  suburbs: {
    id: 'suburbs',
    name: 'MORNING SUBURBS',
    shortLabel: 'Suburbs',
    skyHex: 0x8ed6ff,
    fogHex: 0xbce6ff,
    sunHex: 0xfff8e7,
    sunIntensity: 1.85,
    hemiSkyHex: 0xc2ecff,
    hemiGroundHex: 0x6ca965,
    hemiIntensity: 0.95,
    sunOffset: [16, 28, 14],
    duskFactor: 0.0,
    roadHex: 0x454e5d,
    medianHex: 0x72c968,
    sidewalkHex: 0xd9dfe6,
    minRoadCluster: 1,
    maxRoadCluster: 2,
    railChance: 0.0,
    speedMultiplier: 1.0,
    vehicleWeights: [
      { archetype: 'hatchback', weight: 42 },
      { archetype: 'van', weight: 22 },
      { archetype: 'taxi', weight: 16 },
      { archetype: 'bus', weight: 10 },
      { archetype: 'sports', weight: 10 },
    ],
  },
  downtown: {
    id: 'downtown',
    name: 'GOLDEN-HOUR DOWNTOWN',
    shortLabel: 'Downtown',
    skyHex: 0xffb878,
    fogHex: 0xffcfa0,
    sunHex: 0xffd296,
    sunIntensity: 1.75,
    hemiSkyHex: 0xffdfba,
    hemiGroundHex: 0x7b6a72,
    hemiIntensity: 0.88,
    sunOffset: [24, 18, 12],
    duskFactor: 0.32,
    roadHex: 0x3b4352,
    medianHex: 0x69b56a,
    sidewalkHex: 0xcfd4dc,
    minRoadCluster: 2,
    maxRoadCluster: 3,
    railChance: 0.14,
    speedMultiplier: 1.15,
    vehicleWeights: [
      { archetype: 'taxi', weight: 28 },
      { archetype: 'hatchback', weight: 22 },
      { archetype: 'bus', weight: 16 },
      { archetype: 'van', weight: 16 },
      { archetype: 'police', weight: 8 },
      { archetype: 'sports', weight: 10 },
    ],
  },
  expressway: {
    id: 'expressway',
    name: 'SUNSET EXPRESSWAY',
    shortLabel: 'Expressway',
    skyHex: 0xf47e67,
    fogHex: 0xf79b7c,
    sunHex: 0xffa878,
    sunIntensity: 1.55,
    hemiSkyHex: 0xffb89c,
    hemiGroundHex: 0x524b5d,
    hemiIntensity: 0.82,
    sunOffset: [28, 13, 10],
    duskFactor: 0.62,
    roadHex: 0x323947,
    medianHex: 0x609e65,
    sidewalkHex: 0xbfc5cf,
    minRoadCluster: 3,
    maxRoadCluster: 4,
    railChance: 0.12,
    speedMultiplier: 1.3,
    vehicleWeights: [
      { archetype: 'sports', weight: 24 },
      { archetype: 'semi', weight: 20 },
      { archetype: 'hatchback', weight: 16 },
      { archetype: 'van', weight: 14 },
      { archetype: 'police', weight: 10 },
      { archetype: 'ambulance', weight: 8 },
      { archetype: 'bus', weight: 8 },
    ],
  },
  twilight: {
    id: 'twilight',
    name: 'TWILIGHT NEON STRIP',
    shortLabel: 'Twilight Strip',
    skyHex: 0x1d3557,
    fogHex: 0x264166,
    sunHex: 0x9bc4ff,
    sunIntensity: 1.05,
    hemiSkyHex: 0x457b9d,
    hemiGroundHex: 0x1d2638,
    hemiIntensity: 0.72,
    sunOffset: [-14, 22, 16],
    duskFactor: 1.0,
    roadHex: 0x262d3a,
    medianHex: 0x467c5c,
    sidewalkHex: 0x9aa4b5,
    minRoadCluster: 2,
    maxRoadCluster: 4,
    railChance: 0.18,
    speedMultiplier: 1.4,
    vehicleWeights: [
      { archetype: 'taxi', weight: 22 },
      { archetype: 'sports', weight: 24 },
      { archetype: 'police', weight: 14 },
      { archetype: 'ambulance', weight: 10 },
      { archetype: 'bus', weight: 12 },
      { archetype: 'semi', weight: 10 },
      { archetype: 'hatchback', weight: 8 },
    ],
  },
};

export function getZoneInfoForRow(row: number): {
  zoneId: ZoneId;
  zone: ZonePalette;
  nextZone: ZonePalette;
  tier: number;
  blendToNext: number;
  zoneIndex: number;
} {
  const safeRow = Math.max(0, row);
  const rawZoneIndex = Math.floor(safeRow / ZONE_LENGTH_ROWS);
  const zoneOrderIdx = rawZoneIndex % ZONE_ORDER.length;
  const nextOrderIdx = (zoneOrderIdx + 1) % ZONE_ORDER.length;
  const tier = Math.floor(rawZoneIndex / ZONE_ORDER.length) + 1;

  const progressInZone = (safeRow % ZONE_LENGTH_ROWS) / ZONE_LENGTH_ROWS;
  // Smoothly crossfade lighting during the final 28% of a zone
  const blendStart = 0.72;
  const blendToNext =
    progressInZone > blendStart
      ? Math.min(1, (progressInZone - blendStart) / (1 - blendStart))
      : 0;

  const zoneId = ZONE_ORDER[zoneOrderIdx];
  const nextZoneId = ZONE_ORDER[nextOrderIdx];

  return {
    zoneId,
    zone: ZONES[zoneId],
    nextZone: ZONES[nextZoneId],
    tier,
    blendToNext,
    zoneIndex: rawZoneIndex,
  };
}
