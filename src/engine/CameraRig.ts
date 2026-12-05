import * as THREE from 'three';
import { TILE_SIZE } from '../game/constants';

/**
 * Elevated 3/4 diorama camera rig with responsive portrait-mobile framing,
 * smooth creeping scroll floor for anti-camping pressure, near-miss zoom kick,
 * and damped spring crash shake.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;

  /** Tracks the creeping forward camera row anchor */
  public scrollZ = 0;

  private readonly baseOffset = new THREE.Vector3(5.2, 14.8, 11.4);
  private readonly currentTarget = new THREE.Vector3(0, 0, -2.5);
  private readonly desiredTarget = new THREE.Vector3(0, 0, -2.5);

  private baseFov = 38;
  private fovKick = 0;
  private shakeIntensity = 0;
  private shakeTime = 0;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(this.baseFov, aspect, 1.0, 120);
    this.snapTo(0, 0);
  }

  public snapTo(playerX: number, playerZ: number): void {
    this.scrollZ = playerZ;
    this.currentTarget.set(playerX * 0.52, 0, playerZ - 2.6);
    this.desiredTarget.copy(this.currentTarget);
    this.fovKick = 0;
    this.shakeIntensity = 0;
    this.applyTransform(1);
  }

  public addShake(intensity: number): void {
    this.shakeIntensity = Math.min(1.6, Math.max(this.shakeIntensity, intensity));
  }

  public triggerNearMissPulse(): void {
    this.fovKick = -2.8;
  }

  /**
   * Advances camera follow and optional forward creeping pressure.
   */
  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    isPlaying: boolean,
    farthestRow: number,
    timeScale: number,
  ): void {
    if (isPlaying && farthestRow >= 2) {
      // Gentle creeping forward scroll accelerating gradually with score
      const creepSpeed = (1.05 + Math.min(2.2, farthestRow * 0.012)) * timeScale;
      this.scrollZ -= creepSpeed * dt;
      // Catch up cleanly whenever player hops ahead of creeping scroll
      if (playerZ < this.scrollZ) {
        this.scrollZ += (playerZ - this.scrollZ) * (1 - Math.exp(-5.5 * dt));
      }
    } else {
      this.scrollZ += (playerZ - this.scrollZ) * (1 - Math.exp(-5.5 * dt));
    }

    const focusZ = Math.min(this.scrollZ, playerZ);
    this.desiredTarget.set(playerX * 0.52, 0, focusZ - 2.8);

    const smooth = 1 - Math.exp(-6.8 * dt);
    this.currentTarget.lerp(this.desiredTarget, smooth);

    // Decay near-miss FOV pulse & screen shake
    this.fovKick *= Math.exp(-9.0 * dt);
    if (this.shakeIntensity > 0.005) {
      this.shakeTime += dt * 42;
      this.shakeIntensity *= Math.exp(-7.5 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.applyTransform(this.camera.aspect);
  }

  public getRowBehindOffset(playerZ: number): number {
    // Positive value means player has fallen behind the camera anchor
    return (playerZ - this.scrollZ) / TILE_SIZE;
  }

  private applyTransform(aspect: number): void {
    // On portrait mobile screens, smoothly zoom back so oncoming traffic lanes stay visible
    const safeAspect = Math.max(0.42, aspect || 1);
    const portraitZoom =
      safeAspect < 0.9 ? Math.min(1.52, 0.9 / safeAspect) : 1.0;

    const shakeX =
      this.shakeIntensity > 0
        ? Math.sin(this.shakeTime * 1.1) * this.shakeIntensity * 0.55
        : 0;
    const shakeY =
      this.shakeIntensity > 0
        ? Math.cos(this.shakeTime * 1.37) * this.shakeIntensity * 0.42
        : 0;

    this.camera.position.set(
      this.currentTarget.x + this.baseOffset.x * portraitZoom + shakeX,
      this.baseOffset.y * portraitZoom + shakeY,
      this.currentTarget.z + this.baseOffset.z * portraitZoom,
    );

    const nextFov = this.baseFov + this.fovKick;
    if (Math.abs(this.camera.fov - nextFov) > 0.02) {
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }

    this.camera.lookAt(
      this.currentTarget.x,
      0.3,
      this.currentTarget.z,
    );
  }
}
