export const TILE_SIZE = 2.0;

/** Playable lateral column bounds: [-6, +6] = 13 tiles wide */
export const PLAYABLE_MIN_COL = -6;
export const PLAYABLE_MAX_COL = 6;

/** Decorative side columns rendered outside playable bounds */
export const WORLD_MIN_COL = -12;
export const WORLD_MAX_COL = 12;

/** Horizontal wrap boundary for vehicles in world X units */
export const VEHICLE_WRAP_X = 32;

/** Active sliding window of rows around the player */
export const ROWS_BEHIND_PLAYER = 8;
export const ROWS_AHEAD_PLAYER = 26;

/** Fixed simulation step (60 Hz) */
export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;

/** Movement & Hop timing */
export const HOP_DURATION = 0.135;
export const HOP_ARC_HEIGHT = 1.18;

/** Chicken collision hurtbox (slightly forgiving for crisp arcade feel) */
export const CHICKEN_HALF_WIDTH = 0.42;
export const CHICKEN_HALF_DEPTH = 0.42;

/** Near-miss detection envelope outside vehicle bumper */
export const NEAR_MISS_MARGIN_X = 1.25;
export const NEAR_MISS_COMBO_DURATION = 3.6;
export const MAX_COMBO_MULTIPLIER = 8;

/** Rail crossing choreography */
export const RAIL_WARNING_DURATION = 2.2;
export const RAIL_TRAIN_SPEED = 42.0;
export const RAIL_TRAIN_LENGTH = 26.0;

/** Power-up durations (seconds) */
export const MAGNET_DURATION = 8.5;
export const MAGNET_RADIUS = 8.5;
export const SLOWMO_DURATION = 5.5;
export const SLOWMO_TIME_SCALE = 0.42;
export const SHIELD_INVULN_DURATION = 1.05;

/** Anti-camping pacing pressure */
export const IDLE_HAWK_TIMEOUT = 7.5;
export const CAMERA_BEHIND_KILL_ROWS = 4.2;

/** Urban zone cadence */
export const ZONE_LENGTH_ROWS = 28;
