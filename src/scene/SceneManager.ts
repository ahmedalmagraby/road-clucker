import * as THREE from 'three';
import { getZoneInfoForRow } from '../game/zones';

export class SceneManager {
  public readonly scene: THREE.Scene;
  public readonly renderer: THREE.WebGLRenderer;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;

  public currentDuskFactor = 0;

  private readonly mountEl: HTMLElement;
  private readonly fog: THREE.Fog;
  private readonly skyColor = new THREE.Color(0x8ed6ff);
  private readonly targetSkyColor = new THREE.Color();
  private readonly fogColor = new THREE.Color(0xbce6ff);
  private readonly targetFogColor = new THREE.Color();
  private readonly sunColor = new THREE.Color(0xfff8e7);
  private readonly targetSunColor = new THREE.Color();
  private readonly hemiSkyColor = new THREE.Color(0xc2ecff);
  private readonly targetHemiSky = new THREE.Color();
  private readonly hemiGroundColor = new THREE.Color(0x6ca965);
  private readonly targetHemiGround = new THREE.Color();
  private readonly sunOffset = new THREE.Vector3(16, 28, 14);
  private readonly targetSunOffset = new THREE.Vector3();

  private readonly tmpA = new THREE.Color();
  private readonly tmpB = new THREE.Color();

  constructor(mountEl: HTMLElement) {
    this.mountEl = mountEl;
    this.scene = new THREE.Scene();
    this.scene.background = this.skyColor;

    this.fog = new THREE.Fog(0xbce6ff, 34, 72);
    this.scene.fog = this.fog;

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(mountEl.clientWidth, mountEl.clientHeight);
    mountEl.appendChild(this.renderer.domElement);

    this.hemiLight = new THREE.HemisphereLight(0xc2ecff, 0x6ca965, 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff8e7, 1.85);
    this.sunLight.position.set(16, 28, 14);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.03;

    const d = 20;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 85;

    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
  }

  public applyQuality(
    dpr: number,
    shadowMapSize: number,
    shadowFrustumHalfSize = 20,
  ): void {
    const clampedDpr = Math.min(window.devicePixelRatio || 1, dpr);
    if (Math.abs(this.renderer.getPixelRatio() - clampedDpr) > 0.02) {
      this.renderer.setPixelRatio(clampedDpr);
    }

    const cam = this.sunLight.shadow.camera;
    if (cam.right !== shadowFrustumHalfSize) {
      cam.left = -shadowFrustumHalfSize;
      cam.right = shadowFrustumHalfSize;
      cam.top = shadowFrustumHalfSize;
      cam.bottom = -shadowFrustumHalfSize;
      cam.updateProjectionMatrix();
    }

    if (this.sunLight.shadow.mapSize.x !== shadowMapSize) {
      this.sunLight.shadow.mapSize.set(shadowMapSize, shadowMapSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.sunLight.shadow.needsUpdate = true;
    }
  }

  public resize(camera: THREE.PerspectiveCamera): void {
    const w = Math.max(1, this.mountEl.clientWidth);
    const h = Math.max(1, this.mountEl.clientHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  public updateAtmosphere(
    playerRow: number,
    focusX: number,
    focusZ: number,
    dt: number,
    instant = false,
  ): void {
    const { zone, nextZone, blendToNext } = getZoneInfoForRow(playerRow);

    this.lerpHex(this.targetSkyColor, zone.skyHex, nextZone.skyHex, blendToNext);
    this.lerpHex(this.targetFogColor, zone.fogHex, nextZone.fogHex, blendToNext);
    this.lerpHex(this.targetSunColor, zone.sunHex, nextZone.sunHex, blendToNext);
    this.lerpHex(this.targetHemiSky, zone.hemiSkyHex, nextZone.hemiSkyHex, blendToNext);
    this.lerpHex(this.targetHemiGround, zone.hemiGroundHex, nextZone.hemiGroundHex, blendToNext);

    const targetSunInt =
      zone.sunIntensity + (nextZone.sunIntensity - zone.sunIntensity) * blendToNext;
    const targetHemiInt =
      zone.hemiIntensity + (nextZone.hemiIntensity - zone.hemiIntensity) * blendToNext;
    const targetDusk =
      zone.duskFactor + (nextZone.duskFactor - zone.duskFactor) * blendToNext;

    this.targetSunOffset.set(
      zone.sunOffset[0] + (nextZone.sunOffset[0] - zone.sunOffset[0]) * blendToNext,
      zone.sunOffset[1] + (nextZone.sunOffset[1] - zone.sunOffset[1]) * blendToNext,
      zone.sunOffset[2] + (nextZone.sunOffset[2] - zone.sunOffset[2]) * blendToNext,
    );

    const alpha = instant ? 1 : 1 - Math.exp(-2.8 * dt);

    this.skyColor.lerp(this.targetSkyColor, alpha);
    this.fogColor.lerp(this.targetFogColor, alpha);
    this.fog.color.copy(this.fogColor);

    this.sunColor.lerp(this.targetSunColor, alpha);
    this.sunLight.color.copy(this.sunColor);
    this.sunLight.intensity += (targetSunInt - this.sunLight.intensity) * alpha;

    this.hemiSkyColor.lerp(this.targetHemiSky, alpha);
    this.hemiGroundColor.lerp(this.targetHemiGround, alpha);
    this.hemiLight.color.copy(this.hemiSkyColor);
    this.hemiLight.groundColor.copy(this.hemiGroundColor);
    this.hemiLight.intensity += (targetHemiInt - this.hemiLight.intensity) * alpha;

    this.currentDuskFactor += (targetDusk - this.currentDuskFactor) * alpha;
    this.sunOffset.lerp(this.targetSunOffset, alpha);

    // Snap shadow anchor to texel steps to eliminate shadow shimmer
    const snap = 0.5;
    const sx = Math.round(focusX / snap) * snap;
    const sz = Math.round((focusZ - 4) / snap) * snap;
    this.sunLight.target.position.set(sx, 0, sz);
    this.sunLight.position.set(
      sx + this.sunOffset.x,
      this.sunOffset.y,
      sz + this.sunOffset.z,
    );
    this.sunLight.target.updateMatrixWorld();
  }

  public render(camera: THREE.Camera): void {
    this.renderer.render(this.scene, camera);
  }

  public dispose(): void {
    if (this.sunLight.shadow.map) {
      this.sunLight.shadow.map.dispose();
    }
    this.renderer.dispose();
  }

  private lerpHex(out: THREE.Color, hexA: number, hexB: number, t: number): void {
    this.tmpA.setHex(hexA);
    this.tmpB.setHex(hexB);
    out.copy(this.tmpA).lerp(this.tmpB, t);
  }
}
