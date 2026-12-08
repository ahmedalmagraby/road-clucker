import * as THREE from 'three';
import { TILE_SIZE } from '../game/constants';

/**
 * Elevated 3/4 diorama camera rig with responsive portrait-mobile framing,
 * smooth creeping scroll floor for anti-camping pressure, near-miss zoom kick,
 * and damped spring crash shake.
 */
export class CameraRig {
  public readonly camera: THREE.PerspectiveCamera;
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

  public get focusX(): number {
    return this.currentTarget.x;
  }

  public getCullHalfWidth(): number {
    return this.camera.aspect < 0.85 ? 19 : 26;
  }

  public snapTo(playerX: number, playerZ: number): void {
    this.scrollZ = playerZ;
    const xTrack = this.camera.aspect < 0.85 ? 0.78 : 0.56;
    this.currentTarget.set(playerX * xTrack, 0, playerZ - 2.6);
    this.desiredTarget.copy(this.currentTarget);
    this.fovKick = 0;
    this.shakeIntensity = 0;
    this.applyTransform(this.camera.aspect);
  }

  public addShake(intensity: number): void {
    this.shakeIntensity = Math.min(1.6, Math.max(this.shakeIntensity, intensity));
  }

  public triggerNearMissPulse(): void {
    this.fovKick = -2.4;
  }

  public update(
    dt: number,
    playerX: number,
    playerZ: number,
    isPlaying: boolean,
    farthestRow: number,
    timeScale: number,
  ): void {
    if (isPlaying && farthestRow >= 2) {
      const creepSpeed = (1.05 + Math.min(2.2, farthestRow * 0.012)) * timeScale;
      this.scrollZ -= creepSpeed * dt;
      if (playerZ < this.scrollZ) {
        this.scrollZ += (playerZ - this.scrollZ) * (1 - Math.exp(-5.5 * dt));
      }
    } else {
      this.scrollZ += (playerZ - this.scrollZ) * (1 - Math.exp(-5.5 * dt));
    }

    const focusZ = Math.min(this.scrollZ, playerZ);
    // Stronger lateral tracking on portrait mobile so col = ±6 never clips edge sightlines
    const xTrack = this.camera.aspect < 0.85 ? 0.78 : 0.56;
    this.desiredTarget.set(playerX * xTrack, 0, focusZ - 2.8);

    const smooth = 1 - Math.exp(-7.2 * dt);
    this.currentTarget.lerp(this.desiredTarget, smooth);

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
    return (playerZ - this.scrollZ) / TILE_SIZE;
  }

  private applyTransform(aspect: number): void {
    const safeAspect = Math.max(0.42, aspect || 1);
    const portraitZoom =
      safeAspect < 0.9 ? Math.min(1.64, 0.94 / safeAspect) : 1.0;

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

    this.camera.lookAt(this.currentTarget.x, 0.3, this.currentTarget.z);
  }
}
