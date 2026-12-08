export type GameState =
  | 'TITLE'
  | 'PLAYING'
  | 'PAUSED'
  | 'ROSTER'
  | 'CRASHING'
  | 'HAWK_SNATCH'
  | 'GAME_OVER';

export type Direction = 'up' | 'down' | 'left' | 'right';

export type ZoneId = 'suburbs' | 'downtown' | 'expressway' | 'twilight';

export type LaneType = 'median' | 'sidewalk' | 'road' | 'rail';

export type PropKind =
  | 'tree'
  | 'pine'
  | 'bush'
  | 'bench'
  | 'hydrant'
  | 'lamp'
  | 'cone'
  | 'barrier'
  | 'parkedCar'
  | 'awning'
  | 'neonSign'
  | 'fence';

export type VehicleArchetype =
  | 'hatchback'
  | 'taxi'
  | 'sports'
  | 'van'
  | 'bus'
  | 'semi'
  | 'police'
  | 'ambulance'
  | 'tram';

export type PowerUpType = 'shield' | 'magnet' | 'slowmo';

export type CrashKind = 'pancake' | 'tumble' | 'hawk';

export type QualityPreference = 'auto' | 'high' | 'performance';

export interface LaneProp {
  col: number;
  kind: PropKind;
  blocking: boolean;
  colorIndex: number;
  rotationY: number;
}

export interface VehicleState {
  id: number;
  archetype: VehicleArchetype;
  x: number;
  prevX: number;
  length: number;
  width: number;
  speed: number;
  direction: 1 | -1;
  colorHex: number;
  nearMissAwarded: boolean;
  honked: boolean;
  brakingTimer: number;
  brakingDuration: number;
  wheelAngle: number;
  bobPhase: number;
}

export interface CollectibleState {
  id: number;
  kind: 'corn' | PowerUpType;
  col: number;
  x: number;
  z: number;
  collected: boolean;
  magnetized: boolean;
}

export interface RailState {
  cooldown: number;
  warningTimer: number;
  active: boolean;
  direction: 1 | -1;
  trainX: number;
  prevTrainX: number;
  bellAccumulator: number;
  nearMissAwarded: boolean;
}

export interface LaneData {
  row: number;
  zone: ZoneId;
  tier: number;
  type: LaneType;
  isCrosswalk: boolean;
  isHighway: boolean;
  roadGroupIndex: number;
  roadGroupSize: number;
  direction: 1 | -1;
  speed: number;
  props: LaneProp[];
  blockedCols: Set<number>;
  vehicles: VehicleState[];
  collectibles: CollectibleState[];
  rail: RailState | null;
}

export interface SkinDefinition {
  id: string;
  name: string;
  tagline: string;
  cost: number;
  bodyColor: number;
  wingColor: number;
  bellyColor: number;
  combColor: number;
  beakColor: number;
  legColor: number;
  featherColors: [number, number];
  accentColor: number;
  accessory:
    | 'classic'
    | 'mohawk'
    | 'cyber'
    | 'ninja'
    | 'disco'
    | 'astro'
    | 'royal';
  cluckPitch: number;
  cluckWaveform: OscillatorType;
  previewGradient: string;
}

export interface ActivePowerUps {
  shield: boolean;
  magnetTimer: number;
  slowmoTimer: number;
  invulnTimer: number;
}

export interface SaveData {
  version: number;
  highScore: number;
  totalCorn: number;
  bestCombo: number;
  unlockedSkins: string[];
  equippedSkin: string;
  settings: {
    sfx: boolean;
    music: boolean;
    haptics: boolean;
    dpad: boolean;
    showFps: boolean;
    quality: QualityPreference;
  };
}
