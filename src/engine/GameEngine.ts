import * as THREE from 'three';
import { AudioEngine } from '../audio/AudioEngine';
import { Haptics } from '../audio/Haptics';
import { evaluateCollisions } from '../game/CollisionSystem';
import {
  CAMERA_BEHIND_KILL_ROWS,
  FIXED_DT,
  HOP_ARC_HEIGHT,
  HOP_DURATION,
  IDLE_HAWK_TIMEOUT,
  MAGNET_DURATION,
  MAX_FRAME_DT,
  PLAYABLE_MAX_COL,
  PLAYABLE_MIN_COL,
  RAIL_TRAIN_LENGTH,
  RAIL_TRAIN_SPEED,
  RAIL_WARNING_DURATION,
  ROWS_AHEAD_PLAYER,
  ROWS_BEHIND_PLAYER,
  SHIELD_INVULN_DURATION,
  SLOWMO_DURATION,
  SLOWMO_TIME_SCALE,
  TILE_SIZE,
  VEHICLE_WRAP_X,
} from '../game/constants';
import { ScoreSystem } from '../game/ScoreSystem';
import { getSkinById, SKINS } from '../game/skins';
import type {
  ActivePowerUps,
  Direction,
  GameState,
  LaneData,
  PowerUpType,
  QualityPreference,
  SaveData,
  SkinDefinition,
} from '../game/types';
import { WorldGenerator } from '../game/WorldGenerator';
import { getZoneInfoForRow } from '../game/zones';
import { ChickenModel } from '../scene/ChickenModel';
import { CollectibleFactory } from '../scene/CollectibleFactory';
import { HawkModel } from '../scene/HawkModel';
import { type ActiveLaneVisual, LaneViewBuilder } from '../scene/LaneView';
import { MaterialLibrary } from '../scene/MaterialLibrary';
import { ParticleSystem } from '../scene/ParticleSystem';
import { SceneManager } from '../scene/SceneManager';
import { VehicleFactory } from '../scene/VehicleFactory';
import { CameraRig } from './CameraRig';
import { InputManager } from './InputManager';
import { QualityController } from './QualityController';
import { loadSave, persistSave } from './Storage';

export interface HudSnapshot {
  state: GameState;
  score: number;
  highScore: number;
  totalCorn: number;
  runCorn: number;
  runNearMisses: number;
  isNewBest: boolean;
  zoneShortLabel: string;
  comboMultiplier: number;
  comboNormalized: number;
  powerUps: ActivePowerUps;
  dangerIntensity: number;
  slowMoActive: boolean;
  crashHeadline: string;
  fps: number;
  qualityTier: string;
}

export interface EngineListeners {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onZoneBanner: (zoneName: string, kicker: string) => void;
  onFloatingCallout: (
    screenX: number,
    screenY: number,
    text: string,
    variant: 'corn' | 'near' | 'power' | 'shield',
  ) => void;
  onSaveChanged: (save: SaveData) => void;
}

export class GameEngine {
  public save: SaveData;
  public state: GameState = 'TITLE';

  private readonly mountEl: HTMLElement;
  private readonly listeners: EngineListeners;
  private readonly sceneManager: SceneManager;
  private readonly materials: MaterialLibrary;
  private readonly vehicleFactory: VehicleFactory;
  private readonly collectibleFactory: CollectibleFactory;
  private readonly laneViewBuilder: LaneViewBuilder;
  private readonly particles: ParticleSystem;
  private readonly chicken: ChickenModel;
  private readonly hawk: HawkModel;
  private readonly cameraRig: CameraRig;
  private readonly quality: QualityController;
  private readonly input: InputManager;
  private readonly audio: AudioEngine;
  private readonly haptics: Haptics;
  private readonly worldGen: WorldGenerator;
  private readonly scoreSystem: ScoreSystem;

  private readonly lanes = new Map<number, LaneData>();
  private readonly laneVisuals = new Map<number, ActiveLaneVisual>();

  // Player kinematic & hop state
  private currentRow = 0;
  private currentCol = 0;
  private playerX = 0;
  private playerY = 0;
  private playerZ = 0;

  private isHopping = false;
  private hopElapsed = 0;
  private hopStartX = 0;
  private hopStartZ = 0;
  private hopEndX = 0;
  private hopEndZ = 0;
  private hopTargetRow = 0;
  private hopTargetCol = 0;
  private bufferedDir: Direction | null = null;
  private isCrouching = false;
  private crouchCharge = 0;

  private powerUps: ActivePowerUps = {
    shield: false,
    magnetTimer: 0,
    slowmoTimer: 0,
    invulnTimer: 0,
  };

  private idleTimer = 0;
  private stateBeforeModal: GameState = 'TITLE';
  private crashTimer = 0;
  private gameOverElapsed = 0;
  private crashHeadline = 'FLATTENED BY TRAFFIC';
  private hitstopTimer = 0;
  private dangerIntensity = 0;
  private lastZoneIndex = 0;
  private exhaustAccumulator = 0;

  // Fixed-timestep loop state
  private rafId = 0;
  private lastTimestamp = 0;
  private accumulator = 0;
  private elapsedTime = 0;
  private readonly projVec = new THREE.Vector3();

  constructor(mountEl: HTMLElement, listeners: EngineListeners) {
    this.mountEl = mountEl;
    this.listeners = listeners;
    this.save = loadSave();

    this.quality = new QualityController(this.save.settings.quality);
    this.sceneManager = new SceneManager(mountEl);
    this.applyQualityProfile();

    this.materials = new MaterialLibrary();
    this.vehicleFactory = new VehicleFactory(this.materials);
    this.collectibleFactory = new CollectibleFactory(this.materials);
    this.laneViewBuilder = new LaneViewBuilder(
      this.materials,
      this.vehicleFactory,
      this.collectibleFactory,
    );
    this.particles = new ParticleSystem();
    this.sceneManager.scene.add(this.particles.group);

    this.chicken = new ChickenModel(
      this.materials,
      getSkinById(this.save.equippedSkin),
    );
    this.sceneManager.scene.add(this.chicken.root);

    this.hawk = new HawkModel(this.materials);
    this.sceneManager.scene.add(this.hawk.root);

    const aspect =
      Math.max(1, mountEl.clientWidth) / Math.max(1, mountEl.clientHeight);
    this.cameraRig = new CameraRig(aspect);

    this.audio = new AudioEngine();
    this.audio.setSfxEnabled(this.save.settings.sfx);
    this.audio.setMusicEnabled(this.save.settings.music);

    this.haptics = new Haptics();
    this.haptics.enabled = this.save.settings.haptics;

    this.worldGen = new WorldGenerator();
    this.scoreSystem = new ScoreSystem(this.save.highScore);

    this.input = new InputManager(mountEl, {
      onMove: (dir) => this.handleMoveInput(dir),
      onCrouchChange: (crouching) => this.handleCrouchChange(crouching),
      onPauseToggle: () => this.togglePause(),
      onQuickRestart: () => {
        if (this.state === 'GAME_OVER') this.startNewRun(false);
      },
      onAnyUserGesture: () => this.audio.unlock(),
    });

    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.resetWorldToTitle();
    this.emitHud();
    this.listeners.onSaveChanged(this.save);

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  public get activeSkin(): SkinDefinition {
    return getSkinById(this.save.equippedSkin);
  }

  public startNewRun(triggerInitialHop = true): void {
    this.audio.unlock();
    this.clearWorld();
    this.worldGen.reset();
    this.scoreSystem.reset(this.save.highScore);
    this.particles.clearAll();
    this.hawk.hide();

    this.currentRow = 0;
    this.currentCol = 0;
    this.playerX = 0;
    this.playerY = 0;
    this.playerZ = 0;
    this.isHopping = false;
    this.hopElapsed = 0;
    this.bufferedDir = null;
    this.isCrouching = false;
    this.crouchCharge = 0;
    this.idleTimer = 0;
    this.dangerIntensity = 0;
    this.hitstopTimer = 0;
    this.lastZoneIndex = 0;
    this.powerUps = {
      shield: false,
      magnetTimer: 0,
      slowmoTimer: 0,
      invulnTimer: 0,
    };

    this.chicken.resetPose();
    this.chicken.root.position.set(0, 0, 0);

    this.ensureRowsAround(0);
    this.cameraRig.snapTo(0, 0);
    this.sceneManager.updateAtmosphere(0, 0, 0, 1, true);

    this.state = 'PLAYING';
    this.audio.setGroovePlaying(true);
    this.audio.setSlowMo(false);
    this.input.setEnabled(true);

    if (triggerInitialHop) {
      this.tryStartHop('up');
    }
    this.emitHud();
  }

  public resetWorldToTitle(): void {
    this.clearWorld();
    this.worldGen.reset();
    this.scoreSystem.reset(this.save.highScore);
    this.particles.clearAll();
    this.hawk.hide();

    this.currentRow = 0;
    this.currentCol = 0;
    this.playerX = 0;
    this.playerY = 0;
    this.playerZ = 0;
    this.isHopping = false;
    this.bufferedDir = null;
    this.isCrouching = false;
    this.crouchCharge = 0;
    this.idleTimer = 0;
    this.dangerIntensity = 0;
    this.lastZoneIndex = 0;
    this.powerUps = {
      shield: false,
      magnetTimer: 0,
      slowmoTimer: 0,
      invulnTimer: 0,
    };

    this.chicken.resetPose();
    this.chicken.root.position.set(0, 0, 0);

    this.ensureRowsAround(0);
    this.cameraRig.snapTo(0, 0);
    this.sceneManager.updateAtmosphere(0, 0, 0, 1, true);

    this.state = 'TITLE';
    this.audio.setGroovePlaying(false);
    this.audio.setSlowMo(false);
    this.input.setEnabled(true);
    this.emitHud();
  }

  public togglePause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.audio.setGroovePlaying(false);
      this.isCrouching = false;
      this.crouchCharge = 0;
      this.emitHud();
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.audio.setGroovePlaying(true);
      this.lastTimestamp = performance.now();
      this.emitHud();
    }
  }

  public openRoster(): void {
    if (this.state === 'ROSTER') return;
    this.stateBeforeModal = this.state === 'GAME_OVER' ? 'GAME_OVER' : 'TITLE';
    this.state = 'ROSTER';
    this.input.setEnabled(false);
    this.emitHud();
  }

  public closeRoster(): void {
    if (this.state !== 'ROSTER') return;
    this.state = this.stateBeforeModal;
    this.input.setEnabled(this.state === 'TITLE' || this.state === 'PLAYING');
    this.emitHud();
  }

  public selectOrUnlockSkin(skinId: string): boolean {
    const skin = SKINS.find((s) => s.id === skinId);
    if (!skin) return false;

    const alreadyUnlocked = this.save.unlockedSkins.includes(skinId);
    if (!alreadyUnlocked) {
      if (this.save.totalCorn < skin.cost) return false;
      this.save.totalCorn -= skin.cost;
      this.save.unlockedSkins.push(skinId);
      this.audio.playUnlock();
      this.particles.burstSparkles(this.playerX, 1.1, this.playerZ, 24, 0xffd166);
    } else {
      this.audio.playCluck(skin, 0.2);
    }

    this.save.equippedSkin = skinId;
    this.chicken.applySkin(skin);
    this.chicken.triggerCluck();
    this.particles.burstFeathers(
      this.playerX,
      0.8,
      this.playerZ,
      10,
      skin.featherColors,
      0.85,
    );
    persistSave(this.save);
    this.listeners.onSaveChanged(this.save);
    this.emitHud();
    return true;
  }

  public updateSettings(partial: Partial<SaveData['settings']>): void {
    this.save.settings = { ...this.save.settings, ...partial };
    this.audio.setSfxEnabled(this.save.settings.sfx);
    this.audio.setMusicEnabled(this.save.settings.music);
    this.haptics.enabled = this.save.settings.haptics;

    if (partial.quality) {
      this.quality.setPreference(partial.quality as QualityPreference);
      this.applyQualityProfile();
    }

    persistSave(this.save);
    this.listeners.onSaveChanged(this.save);
    this.emitHud();
  }

  public toggleQuickMute(): void {
    const next = !(this.save.settings.sfx || this.save.settings.music);
    this.updateSettings({ sfx: next, music: next });
  }

  public triggerDpadDirection(dir: Direction): void {
    this.input.triggerDirection(dir);
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
    this.input.destroy();
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.sceneManager.renderer.dispose();
  }

  private handleMoveInput(dir: Direction): void {
    if (this.state === 'TITLE') {
      this.startNewRun(false);
      this.tryStartHop(dir);
      return;
    }

    if (this.state === 'GAME_OVER' && dir === 'up') {
      if (this.gameOverElapsed >= 0.35) {
        this.startNewRun(false);
      }
      return;
    }

    if (this.state !== 'PLAYING') return;

    if (this.isHopping) {
      if (this.hopElapsed / HOP_DURATION >= 0.28) {
        this.bufferedDir = dir;
      }
      return;
    }

    this.tryStartHop(dir);
  }

  private handleCrouchChange(crouching: boolean): void {
    if (this.state !== 'PLAYING' && this.state !== 'TITLE') {
      this.isCrouching = false;
      return;
    }
    this.isCrouching = crouching;
  }

  private tryStartHop(dir: Direction): void {
    let nextRow = this.currentRow;
    let nextCol = this.currentCol;
    let yaw = Math.PI;

    switch (dir) {
      case 'up':
        nextRow += 1;
        yaw = Math.PI;
        break;
      case 'down':
        nextRow -= 1;
        yaw = 0;
        break;
      case 'left':
        nextCol -= 1;
        yaw = -Math.PI / 2;
        break;
      case 'right':
        nextCol += 1;
        yaw = Math.PI / 2;
        break;
    }

    this.chicken.setTargetYaw(yaw);

    // Enforce playable lateral bounds & safe rear boundary
    if (nextCol < PLAYABLE_MIN_COL || nextCol > PLAYABLE_MAX_COL) {
      this.chicken.triggerCluck();
      return;
    }
    if (nextRow < -2) {
      this.chicken.triggerCluck();
      return;
    }

    const targetLane = this.lanes.get(nextRow);
    if (targetLane && targetLane.blockedCols.has(nextCol)) {
      // Comic obstacle bump cluck
      this.chicken.triggerCluck();
      this.audio.playCluck(this.activeSkin, 0.14);
      this.cameraRig.addShake(0.14);
      return;
    }

    this.isHopping = true;
    this.hopElapsed = 0;
    this.hopStartX = this.playerX;
    this.hopStartZ = this.playerZ;
    this.hopTargetRow = nextRow;
    this.hopTargetCol = nextCol;
    this.hopEndX = nextCol * TILE_SIZE;
    this.hopEndZ = -nextRow * TILE_SIZE;
    this.idleTimer = 0;
    this.crouchCharge = 0;

    const skin = this.activeSkin;
    this.chicken.triggerCluck();
    this.audio.playHop(skin);
    this.haptics.hop();

    // Signature skin hop trails
    if (skin.accessory === 'astro') {
      this.particles.burstDust(this.playerX, 0.35, this.playerZ, 5, 0xbae6fd);
    } else if (skin.accessory === 'royal') {
      this.particles.burstSparkles(this.playerX, 0.5, this.playerZ, 5, 0xffd166);
    }
  }

  private frame = (timestamp: number): void => {
    this.rafId = requestAnimationFrame(this.frame);

    const rawDt = Math.min(MAX_FRAME_DT, Math.max(0.001, (timestamp - this.lastTimestamp) / 1000));
    this.lastTimestamp = timestamp;

    // Adaptive 60FPS Quality Governor
    if (this.quality.recordFrame(rawDt)) {
      this.applyQualityProfile();
    }

    if (this.state === 'PAUSED') {
      this.sceneManager.render(this.cameraRig.camera);
      return;
    }

    // Brief tactile hitstop on near-miss or shield save
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.cameraRig.update(
        rawDt,
        this.playerX,
        this.playerZ,
        false,
        this.scoreSystem.farthestRow,
        1,
      );
      this.sceneManager.render(this.cameraRig.camera);
      return;
    }

    this.accumulator += rawDt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 4) {
      this.fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }

    this.updateVisuals(rawDt);
    this.sceneManager.render(this.cameraRig.camera);
    this.emitHud();
  };

  private fixedUpdate(dt: number): void {
    this.elapsedTime += dt;

    // Power-up timer decay
    if (this.powerUps.magnetTimer > 0) {
      this.powerUps.magnetTimer = Math.max(0, this.powerUps.magnetTimer - dt);
    }
    if (this.powerUps.invulnTimer > 0) {
      this.powerUps.invulnTimer = Math.max(0, this.powerUps.invulnTimer - dt);
    }
    if (this.powerUps.slowmoTimer > 0) {
      this.powerUps.slowmoTimer = Math.max(0, this.powerUps.slowmoTimer - dt);
      if (this.powerUps.slowmoTimer <= 0) {
        this.audio.setSlowMo(false);
      }
    }

    const trafficTimeScale =
      this.powerUps.slowmoTimer > 0 && this.state === 'PLAYING'
        ? SLOWMO_TIME_SCALE
        : 1.0;

    // Update road traffic & city rail crossings continuously (including lively Title screen!)
    this.stepTrafficAndRails(dt * trafficTimeScale);

    // Update procedural audio groove
    this.audio.update(dt);

    if (this.state === 'PLAYING') {
      this.scoreSystem.update(dt);
      this.stepPlayerPlaying(dt);
    } else if (this.state === 'CRASHING') {
      this.crashTimer += dt;
      if (this.crashTimer >= 1.2) {
        this.finishRunToGameOver();
      }
    } else if (this.state === 'HAWK_SNATCH') {
      const hawkState = this.hawk.update(dt);
      if (hawkState.carryingChicken) {
        this.chicken.root.position.set(
          hawkState.position.x,
          hawkState.position.y - 0.65,
          hawkState.position.z,
        );
      }
      if (hawkState.done) {
        this.hawk.hide();
        this.finishRunToGameOver();
      }
    } else if (this.state === 'GAME_OVER') {
      this.gameOverElapsed += dt;
    }

    // Update camera & atmosphere
    this.cameraRig.update(
      dt,
      this.playerX,
      this.playerZ,
      this.state === 'PLAYING',
      this.scoreSystem.farthestRow,
      trafficTimeScale,
    );

    this.sceneManager.updateAtmosphere(
      Math.max(0, this.currentRow),
      this.playerX,
      this.playerZ,
      dt,
    );
  }

  private stepPlayerPlaying(dt: number): void {
    // Hold-to-crouch anticipation progression
    if (this.isCrouching && !this.isHopping) {
      this.crouchCharge = Math.min(1, this.crouchCharge + dt * 5.2);
    } else {
      this.crouchCharge = Math.max(0, this.crouchCharge - dt * 9.0);
    }

    // Advance active hop arc
    if (this.isHopping) {
      this.hopElapsed += dt;
      const t = Math.min(1, this.hopElapsed / HOP_DURATION);
      const ease = 1 - Math.pow(1 - t, 2.1);

      this.playerX = this.hopStartX + (this.hopEndX - this.hopStartX) * ease;
      this.playerZ = this.hopStartZ + (this.hopEndZ - this.hopStartZ) * ease;
      this.playerY = Math.sin(t * Math.PI) * HOP_ARC_HEIGHT;

      if (t >= 1) {
        this.isHopping = false;
        this.playerX = this.hopEndX;
        this.playerZ = this.hopEndZ;
        this.playerY = 0;
        this.currentRow = this.hopTargetRow;
        this.currentCol = this.hopTargetCol;

        this.chicken.triggerLandingImpact();
        this.particles.burstDust(this.playerX, 0.06, this.playerZ, 6);

        // Register progress & stream new lanes ahead
        const advanced = this.scoreSystem.registerRow(this.currentRow);
        if (advanced) {
          this.ensureRowsAround(this.currentRow);
          this.checkZoneTransition(this.currentRow);
        }

        // Fire buffered tap/swipe immediately for ultra-responsive feel
        if (this.bufferedDir) {
          const next = this.bufferedDir;
          this.bufferedDir = null;
          this.tryStartHop(next);
        }
      }
    } else if (this.scoreSystem.farthestRow >= 1) {
      this.idleTimer += dt;
    }

    this.chicken.root.position.set(this.playerX, this.playerY, this.playerZ);

    // Evaluate vehicle collisions, near-misses, corn & power-up pickups
    const outcome = evaluateCollisions(
      {
        x: this.playerX,
        z: this.playerZ,
        row: this.currentRow,
        col: this.currentCol,
        isHopping: this.isHopping,
        hopProgress: this.isHopping ? this.hopElapsed / HOP_DURATION : 0,
      },
      this.lanes,
      this.powerUps,
      dt,
    );

    // Proximity car honks
    for (const hv of outcome.honkVehicles) {
      const heavy = hv.archetype === 'bus' || hv.archetype === 'semi';
      this.audio.playHorn(heavy);
    }

    // Golden Corn pickups
    for (const corn of outcome.collectedCorn) {
      this.scoreSystem.registerCorn(1);
      this.save.totalCorn += 1;
      this.audio.playCorn();
      this.haptics.corn();
      this.particles.burstSparkles(corn.x, 0.65, corn.z, 12, 0xffca3a);
      this.spawnCallout(corn.x, 1.3, corn.z, '+1 CORN', 'corn');
    }

    // Power-Up pickups
    for (const p of outcome.collectedPowerUps) {
      this.activatePowerUp(p.type, p.x, p.z);
    }

    // Near-Miss combo triggers!
    if (outcome.nearMissCount > 0 && outcome.nearMissPosition) {
      const { multiplier, bonusAwarded } = this.scoreSystem.registerNearMiss(
        outcome.nearMissCount,
      );
      this.hitstopTimer = 0.042;
      this.cameraRig.triggerNearMissPulse();
      this.chicken.triggerCluck();
      this.audio.playNearMiss(multiplier);
      this.haptics.nearMiss();
      this.particles.burstFeathers(
        this.playerX,
        0.75,
        this.playerZ,
        10,
        this.activeSkin.featherColors,
        0.95,
      );
      this.particles.burstSparkles(this.playerX, 0.9, this.playerZ, 10, 0x38bdf8);
      this.spawnCallout(
        outcome.nearMissPosition.x,
        1.6,
        outcome.nearMissPosition.z,
        `CLOSE! ×${multiplier} (+${bonusAwarded})`,
        'near',
      );
    }

    // Shield Save!
    if (outcome.shieldConsumed) {
      this.powerUps.shield = false;
      this.powerUps.invulnTimer = SHIELD_INVULN_DURATION;
      this.hitstopTimer = 0.065;
      this.cameraRig.addShake(0.65);
      this.audio.playShieldSave();
      this.haptics.powerUp();
      this.particles.burstSparkles(this.playerX, 0.9, this.playerZ, 26, 0xffd166);
      this.particles.burstFeathers(
        this.playerX,
        0.7,
        this.playerZ,
        14,
        this.activeSkin.featherColors,
        1.0,
      );
      this.spawnCallout(this.playerX, 1.7, this.playerZ, 'SHIELD SAVED!', 'shield');
      return;
    }

    // Fatal Collision!
    if (outcome.hit && outcome.crashKind) {
      this.state = 'CRASHING';
      this.crashTimer = 0;
      this.audio.setGroovePlaying(false);
      this.audio.setSlowMo(false);
      this.powerUps.slowmoTimer = 0;

      if (!outcome.hitVehicle) {
        this.crashHeadline = 'CLIPPED BY EXPRESS TRAM';
      } else if (outcome.crashKind === 'pancake') {
        this.crashHeadline = 'FLATTENED BY TRAFFIC';
      } else {
        this.crashHeadline = 'LAUNCHED OFF THE ROAD';
      }

      this.chicken.triggerCrash(outcome.crashKind, outcome.hitVelocityX);
      this.cameraRig.addShake(1.15);
      this.audio.playCrash(this.activeSkin);
      this.haptics.crash();

      this.particles.burstFeathers(
        this.playerX,
        0.6,
        this.playerZ,
        38,
        this.activeSkin.featherColors,
        1.35,
      );
      this.particles.stampSkidMarks(this.playerX, this.playerZ);
      return;
    }

    // Anti-Camping Danger Indicator & Swooping Hawk Trigger
    const rowsBehind = this.cameraRig.getRowBehindOffset(this.playerZ);
    const idleRatio = Math.max(0, (this.idleTimer - 4.2) / (IDLE_HAWK_TIMEOUT - 4.2));
    const behindRatio = Math.max(0, (rowsBehind - 2.3) / (CAMERA_BEHIND_KILL_ROWS - 2.3));
    this.dangerIntensity = Math.min(1, Math.max(idleRatio, behindRatio));

    if (
      this.scoreSystem.farthestRow >= 1 &&
      (this.idleTimer >= IDLE_HAWK_TIMEOUT || rowsBehind >= CAMERA_BEHIND_KILL_ROWS)
    ) {
      this.state = 'HAWK_SNATCH';
      this.crashHeadline = 'SNATCHED BY A HAWK!';
      this.dangerIntensity = 0;
      this.audio.setGroovePlaying(false);
      this.audio.setSlowMo(false);
      this.audio.playHawkScreech();
      this.haptics.crash();
      this.hawk.startSwoop(this.playerX, this.playerZ);
      this.particles.burstFeathers(
        this.playerX,
        0.7,
        this.playerZ,
        24,
        this.activeSkin.featherColors,
        1.1,
      );
    }
  }

  private activatePowerUp(type: PowerUpType, x: number, z: number): void {
    this.audio.playPowerUp();
    this.haptics.powerUp();

    if (type === 'shield') {
      this.powerUps.shield = true;
      this.particles.burstSparkles(x, 0.8, z, 20, 0xffd166);
      this.spawnCallout(x, 1.55, z, 'FEATHER SHIELD!', 'power');
    } else if (type === 'magnet') {
      this.powerUps.magnetTimer = MAGNET_DURATION;
      this.particles.burstSparkles(x, 0.8, z, 20, 0x38bdf8);
      this.spawnCallout(x, 1.55, z, 'CORN MAGNET!', 'power');
    } else {
      this.powerUps.slowmoTimer = SLOWMO_DURATION;
      this.audio.setSlowMo(true);
      this.particles.burstSparkles(x, 0.8, z, 20, 0x2ec4b6);
      this.spawnCallout(x, 1.55, z, 'TIME SLOW!', 'power');
    }
  }

  private stepTrafficAndRails(dt: number): void {
    this.exhaustAccumulator += dt * this.quality.profile.ambientParticleScale;
    const emitExhaustThisStep = this.exhaustAccumulator >= 0.14;
    if (emitExhaustThisStep) this.exhaustAccumulator = 0;

    let closestCarDeltaX: number | null = null;
    let closestCarDist = 7.5;

    for (const lane of this.lanes.values()) {
      const laneZ = -lane.row * TILE_SIZE;

      if (lane.type === 'road') {
        for (const v of lane.vehicles) {
          const brakeScale = v.brakingTimer > 0 ? Math.max(0.08, 1 - v.brakingTimer) : 1;
          if (v.brakingTimer > 0) {
            v.brakingTimer = Math.max(0, v.brakingTimer - dt);
          }

          const moveSpeed = v.speed * brakeScale;
          v.x += v.direction * moveSpeed * dt;
          v.wheelAngle += (moveSpeed * dt) / 0.28;
          v.bobPhase += dt * (8.5 + moveSpeed * 0.45);

          // Wrap vehicle seamlessly around off-screen boundary
          if (v.direction === 1 && v.x > VEHICLE_WRAP_X) {
            v.x = -VEHICLE_WRAP_X;
            v.nearMissAwarded = false;
            v.honked = false;
          } else if (v.direction === -1 && v.x < -VEHICLE_WRAP_X) {
            v.x = VEHICLE_WRAP_X;
            v.nearMissAwarded = false;
            v.honked = false;
          }

          // Subtle tailpipe exhaust puffs on nearby vehicles
          if (
            emitExhaustThisStep &&
            Math.abs(lane.row - this.currentRow) <= 6 &&
            Math.abs(v.x - this.playerX) < 16 &&
            Math.random() < 0.28
          ) {
            const tailX = v.x - v.direction * (v.length * 0.5 + 0.12);
            this.particles.emitExhaust(tailX, 0.28, laneZ, v.direction);
          }

          // Feed curious idle head-glance toward nearest car 1–2 rows ahead
          if (lane.row >= this.currentRow && lane.row <= this.currentRow + 2) {
            const dx = v.x - this.playerX;
            const d = Math.abs(dx);
            if (d < closestCarDist) {
              closestCarDist = d;
              closestCarDeltaX = dx;
            }
          }
        }
      } else if (lane.type === 'rail' && lane.rail) {
        const r = lane.rail;
        const nearPlayer = Math.abs(lane.row - this.currentRow) <= 10;

        if (r.active) {
          r.trainX += r.direction * RAIL_TRAIN_SPEED * dt;
          if (Math.abs(lane.row - this.currentRow) <= 2 && Math.abs(r.trainX - this.playerX) < 12) {
            this.cameraRig.addShake(0.16);
          }
          if (
            (r.direction === 1 && r.trainX > VEHICLE_WRAP_X + RAIL_TRAIN_LENGTH) ||
            (r.direction === -1 && r.trainX < -(VEHICLE_WRAP_X + RAIL_TRAIN_LENGTH))
          ) {
            r.active = false;
            r.cooldown = 4.5 + Math.random() * 4.5;
            r.nearMissAwarded = false;
          }
        } else if (r.warningTimer > 0) {
          r.warningTimer -= dt;
          r.bellAccumulator += dt;
          if (r.bellAccumulator >= 0.48) {
            r.bellAccumulator = 0;
            if (nearPlayer && this.state === 'PLAYING') {
              this.audio.playRailBell();
            }
          }
          if (r.warningTimer <= 0) {
            r.active = true;
            r.trainX = -r.direction * (VEHICLE_WRAP_X + RAIL_TRAIN_LENGTH * 0.65);
          }
        } else {
          r.cooldown -= dt;
          if (r.cooldown <= 0) {
            r.warningTimer = RAIL_WARNING_DURATION;
            r.bellAccumulator = 0.48;
          }
        }
      }
    }

    this.chicken.setTrafficGlance(closestCarDeltaX);
  }

  private updateVisuals(dt: number): void {
    this.materials.updateTimeEffects(dt, this.sceneManager.currentDuskFactor);
    this.particles.update(dt);

    const hopProgress = this.isHopping
      ? Math.min(1, this.hopElapsed / HOP_DURATION)
      : 0;
    this.chicken.update(
      dt,
      this.isHopping,
      hopProgress,
      this.crouchCharge,
      this.powerUps,
    );

    for (const visual of this.laneVisuals.values()) {
      this.laneViewBuilder.updateVisual(visual, this.elapsedTime, dt);
    }
  }

  private ensureRowsAround(centerRow: number): void {
    const minRow = centerRow - ROWS_BEHIND_PLAYER;
    const maxRow = centerRow + ROWS_AHEAD_PLAYER;

    // Recycle rows far behind the camera
    for (const [row, visual] of this.laneVisuals.entries()) {
      if (row < minRow) {
        this.laneViewBuilder.releaseVisual(visual);
        this.laneVisuals.delete(row);
        this.lanes.delete(row);
      }
    }

    // Generate & attach new rows ahead
    for (let r = minRow; r <= maxRow; r++) {
      if (this.lanes.has(r)) continue;
      const data = this.worldGen.generateRow(r);
      this.lanes.set(r, data);
      const visual = this.laneViewBuilder.createVisual(data);
      this.laneVisuals.set(r, visual);
      this.sceneManager.scene.add(visual.group);
    }
  }

  private clearWorld(): void {
    for (const visual of this.laneVisuals.values()) {
      this.laneViewBuilder.releaseVisual(visual);
    }
    this.laneVisuals.clear();
    this.lanes.clear();
  }

  private checkZoneTransition(row: number): void {
    const info = getZoneInfoForRow(row);
    if (info.zoneIndex > this.lastZoneIndex) {
      this.lastZoneIndex = info.zoneIndex;
      const kicker = info.tier > 1 ? `TIER ${info.tier} · ENTERING` : 'ENTERING ZONE';
      this.listeners.onZoneBanner(info.zone.name, kicker);
    }
  }

  private finishRunToGameOver(): void {
    this.state = 'GAME_OVER';
    this.gameOverElapsed = 0;
    this.dangerIntensity = 0;

    if (this.scoreSystem.score > this.save.highScore) {
      this.save.highScore = this.scoreSystem.score;
    }
    if (this.scoreSystem.runBestCombo > this.save.bestCombo) {
      this.save.bestCombo = this.scoreSystem.runBestCombo;
    }
    persistSave(this.save);
    this.listeners.onSaveChanged(this.save);
    this.emitHud();
  }

  private spawnCallout(
    worldX: number,
    worldY: number,
    worldZ: number,
    text: string,
    variant: 'corn' | 'near' | 'power' | 'shield',
  ): void {
    this.projVec.set(worldX, worldY, worldZ).project(this.cameraRig.camera);
    const sx = (this.projVec.x * 0.5 + 0.5) * this.mountEl.clientWidth;
    const sy = (-this.projVec.y * 0.5 + 0.5) * this.mountEl.clientHeight;
    this.listeners.onFloatingCallout(sx, sy, text, variant);
  }

  private applyQualityProfile(): void {
    const profile = this.quality.profile;
    this.sceneManager.applyQuality(profile.maxDpr, profile.shadowMapSize);
  }

  private emitHud(): void {
    const zoneInfo = getZoneInfoForRow(Math.max(0, this.currentRow));
    this.listeners.onHudUpdate({
      state: this.state,
      score: this.scoreSystem.score,
      highScore: Math.max(this.save.highScore, this.scoreSystem.highScore),
      totalCorn: this.save.totalCorn,
      runCorn: this.scoreSystem.runCorn,
      runNearMisses: this.scoreSystem.runNearMisses,
      isNewBest: this.scoreSystem.isNewBest,
      zoneShortLabel: zoneInfo.zone.shortLabel,
      comboMultiplier: this.scoreSystem.comboMultiplier,
      comboNormalized: this.scoreSystem.comboNormalized,
      powerUps: { ...this.powerUps },
      dangerIntensity: this.dangerIntensity,
      slowMoActive: this.powerUps.slowmoTimer > 0 && this.state === 'PLAYING',
      crashHeadline: this.crashHeadline,
      fps: this.quality.fps,
      qualityTier: this.quality.profile.tierLabel,
    });
  }

  private handleResize = (): void => {
    this.sceneManager.resize(this.cameraRig.camera);
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden && this.state === 'PLAYING') {
      this.togglePause();
    }
  };
}
