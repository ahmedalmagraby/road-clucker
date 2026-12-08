import * as THREE from 'three';

function createCanvasTexture(
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (ctx) draw(ctx, width, height);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Centralized shared material & procedural texture registry.
 * Eliminates per-row shader/texture duplication and updates all dusk-reactive
 * headlights, streetlamps, glowing windows, and emergency flashers in O(1) time.
 */
export class MaterialLibrary {
  private standardCache = new Map<string, THREE.MeshStandardMaterial>();
  private basicCache = new Map<string, THREE.MeshBasicMaterial>();
  private textures: THREE.Texture[] = [];

  // Shared dusk-responsive emissive materials
  public readonly headlightLensMat: THREE.MeshStandardMaterial;
  public readonly headlightBeamMat: THREE.MeshBasicMaterial;
  public readonly taillightMat: THREE.MeshStandardMaterial;
  public readonly brakeLightMat: THREE.MeshStandardMaterial;
  public readonly streetlampBulbMat: THREE.MeshStandardMaterial;
  public readonly streetlampPoolMat: THREE.MeshBasicMaterial;
  public readonly windowDuskMat: THREE.MeshStandardMaterial;
  public readonly taxiSignMat: THREE.MeshStandardMaterial;
  public readonly policeRedMat: THREE.MeshStandardMaterial;
  public readonly policeBlueMat: THREE.MeshStandardMaterial;
  public readonly amberBeaconMat: THREE.MeshStandardMaterial;
  public readonly neonSignMats: THREE.MeshStandardMaterial[];

  // Shared contact shadows & special character materials
  public readonly contactShadowMat: THREE.MeshBasicMaterial;
  public readonly vehicleAoMat: THREE.MeshBasicMaterial;
  public readonly astroHelmetMat: THREE.MeshStandardMaterial;
  public readonly shieldBubbleMat: THREE.MeshStandardMaterial;
  public readonly magnetRingMat: THREE.MeshBasicMaterial;

  // Shared batched road / sidewalk / rail textured materials (1 draw call per strip!)
  public readonly sidewalkTileMat: THREE.MeshStandardMaterial;
  public readonly boomStripeMat: THREE.MeshStandardMaterial;
  public readonly crosswalkStripMat: THREE.MeshBasicMaterial;
  public readonly roadDashStripMat: THREE.MeshBasicMaterial;
  public readonly highwayYellowStripMat: THREE.MeshBasicMaterial;
  public readonly railSleepersStripMat: THREE.MeshStandardMaterial;
  public readonly taxiStripeMat: THREE.MeshStandardMaterial;
  public readonly glassMat: THREE.MeshStandardMaterial;
  public readonly tireMat: THREE.MeshStandardMaterial;
  public readonly hubcapMat: THREE.MeshStandardMaterial;
  public readonly chromeMat: THREE.MeshStandardMaterial;

  private emergencyPhase = 0;

  constructor() {
    this.headlightLensMat = new THREE.MeshStandardMaterial({
      color: 0xfff8dc,
      emissive: 0xfff3b0,
      emissiveIntensity: 0.35,
      roughness: 0.2,
    });

    // Soft conical gradient texture for natural twilight headlight beams
    const beamTex = this.trackTex(
      createCanvasTexture(128, 64, (ctx, w, h) => {
        const grad = ctx.createLinearGradient(0, 0, w, 0);
        grad.addColorStop(0.0, 'rgba(255, 244, 194, 0.92)');
        grad.addColorStop(0.45, 'rgba(255, 240, 178, 0.38)');
        grad.addColorStop(1.0, 'rgba(255, 240, 178, 0.0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, h * 0.24);
        ctx.lineTo(w, 0);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h * 0.76);
        ctx.closePath();
        ctx.fill();
      }),
    );

    this.headlightBeamMat = new THREE.MeshBasicMaterial({
      map: beamTex,
      transparent: true,
      opacity: 0.04,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    this.taillightMat = new THREE.MeshStandardMaterial({
      color: 0xd62828,
      emissive: 0xff2a2a,
      emissiveIntensity: 0.45,
      roughness: 0.25,
    });

    this.brakeLightMat = new THREE.MeshStandardMaterial({
      color: 0xff3b30,
      emissive: 0xff2222,
      emissiveIntensity: 1.9,
      roughness: 0.2,
    });

    this.streetlampBulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3cc,
      emissive: 0xffd166,
      emissiveIntensity: 0.2,
      roughness: 0.2,
    });

    const poolTex = this.trackTex(
      createCanvasTexture(128, 128, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        g.addColorStop(0.0, 'rgba(255, 224, 130, 0.9)');
        g.addColorStop(0.48, 'rgba(255, 214, 112, 0.35)');
        g.addColorStop(1.0, 'rgba(255, 214, 112, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }),
    );

    this.streetlampPoolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Soft radial contact shadow for chicken
    const contactTex = this.trackTex(
      createCanvasTexture(64, 64, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, w / 2);
        g.addColorStop(0.0, 'rgba(15, 23, 42, 0.56)');
        g.addColorStop(0.55, 'rgba(15, 23, 42, 0.28)');
        g.addColorStop(1.0, 'rgba(15, 23, 42, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }),
    );

    this.contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactTex,
      transparent: true,
      depthWrite: false,
    });

    // Soft rectangular ambient-occlusion shadow under vehicle chassis
    const carAoTex = this.trackTex(
      createCanvasTexture(64, 64, (ctx, w, h) => {
        const g = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.52);
        g.addColorStop(0.0, 'rgba(12, 18, 30, 0.62)');
        g.addColorStop(0.72, 'rgba(12, 18, 30, 0.34)');
        g.addColorStop(1.0, 'rgba(12, 18, 30, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      }),
    );

    this.vehicleAoMat = new THREE.MeshBasicMaterial({
      map: carAoTex,
      transparent: true,
      depthWrite: false,
    });

    this.astroHelmetMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      roughness: 0.08,
      metalness: 0.1,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });

    this.shieldBubbleMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.28,
      roughness: 0.15,
      depthWrite: false,
    });

    this.magnetRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });

    this.windowDuskMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      emissive: 0xffdf8e,
      emissiveIntensity: 0.05,
      roughness: 0.18,
      metalness: 0.25,
    });

    this.taxiSignMat = new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xffc300,
      emissiveIntensity: 0.5,
      roughness: 0.3,
    });

    this.policeRedMat = new THREE.MeshStandardMaterial({
      color: 0xff2a2a,
      emissive: 0xff1e1e,
      emissiveIntensity: 1.8,
      roughness: 0.2,
    });

    this.policeBlueMat = new THREE.MeshStandardMaterial({
      color: 0x2a8cff,
      emissive: 0x1d7bff,
      emissiveIntensity: 0.3,
      roughness: 0.2,
    });

    this.amberBeaconMat = new THREE.MeshStandardMaterial({
      color: 0xffa600,
      emissive: 0xff9500,
      emissiveIntensity: 0.9,
      roughness: 0.25,
    });

    this.neonSignMats = [0xff595e, 0x00d9ff, 0xffca3a, 0x2ec4b6].map(
      (hex) =>
        new THREE.MeshStandardMaterial({
          color: hex,
          emissive: hex,
          emissiveIntensity: 0.35,
          roughness: 0.3,
        }),
    );

    const sidewalkTex = this.trackTex(
      createCanvasTexture(
        128,
        128,
        (ctx, w, h) => {
          ctx.fillStyle = '#d3dae3';
          ctx.fillRect(0, 0, w, h);
          ctx.strokeStyle = '#b7c1ce';
          ctx.lineWidth = 4;
          ctx.strokeRect(2, 2, w - 4, h - 4);
          ctx.beginPath();
          ctx.moveTo(w / 2, 0);
          ctx.lineTo(w / 2, h);
          ctx.stroke();
        },
        24,
        1,
      ),
    );
    this.sidewalkTileMat = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.88,
      metalness: 0.02,
    });

    const boomTex = this.trackTex(
      createCanvasTexture(
        128,
        32,
        (ctx, w, h) => {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#e63946';
          for (let x = -h; x < w + h; x += 32) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + 16, 0);
            ctx.lineTo(x + 32, h);
            ctx.lineTo(x + 16, h);
            ctx.closePath();
            ctx.fill();
          }
        },
        3,
        1,
      ),
    );
    this.boomStripeMat = new THREE.MeshStandardMaterial({
      map: boomTex,
      roughness: 0.45,
    });

    // Single-quad crosswalk zebra texture (replaces 7 individual meshes!)
    const zebraTex = this.trackTex(
      createCanvasTexture(
        128,
        64,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(w * 0.33, 2, w * 0.34, h - 4);
        },
        8,
        1,
      ),
    );
    this.crosswalkStripMat = new THREE.MeshBasicMaterial({
      map: zebraTex,
      transparent: true,
      depthWrite: false,
    });

    // Single-quad dashed road lane line texture (replaces 14 individual meshes!)
    const dashTex = this.trackTex(
      createCanvasTexture(
        128,
        16,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#e2e8f0';
          ctx.fillRect(10, 2, w * 0.42, h - 4);
        },
        16,
        1,
      ),
    );
    this.roadDashStripMat = new THREE.MeshBasicMaterial({
      map: dashTex,
      transparent: true,
      depthWrite: false,
    });

    // Double-yellow highway center line texture
    const highwayTex = this.trackTex(
      createCanvasTexture(64, 32, (ctx, w, h) => {
        ctx.clearRect(0, 0, w, h);
        ctx.fillStyle = '#ffc300';
        ctx.fillRect(0, 4, w, 8);
        ctx.fillRect(0, h - 12, w, 8);
      }),
    );
    this.highwayYellowStripMat = new THREE.MeshBasicMaterial({
      map: highwayTex,
      transparent: true,
      depthWrite: false,
    });

    // Single-quad wooden railway sleeper strip (replaces 50 individual sleeper meshes!)
    const tieTex = this.trackTex(
      createCanvasTexture(
        64,
        64,
        (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          ctx.fillStyle = '#6b4c3b';
          ctx.fillRect(16, 4, 24, h - 8);
          ctx.fillStyle = '#573d2f';
          ctx.fillRect(16, h - 10, 24, 6);
        },
        48,
        1,
      ),
    );
    this.railSleepersStripMat = new THREE.MeshStandardMaterial({
      map: tieTex,
      transparent: true,
      alphaTest: 0.3,
      roughness: 0.9,
      metalness: 0.02,
    });

    const taxiTex = this.trackTex(
      createCanvasTexture(
        64,
        16,
        (ctx, w, h) => {
          ctx.fillStyle = '#ffbe0b';
          ctx.fillRect(0, 0, w, h);
          ctx.fillStyle = '#1e2430';
          const sq = 8;
          for (let y = 0; y < h; y += sq) {
            for (let x = 0; x < w; x += sq) {
              if (((x + y) / sq) % 2 === 0) {
                ctx.fillRect(x, y, sq, sq);
              }
            }
          }
        },
        4,
        1,
      ),
    );
    this.taxiStripeMat = new THREE.MeshStandardMaterial({
      map: taxiTex,
      roughness: 0.4,
    });

    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0x263547,
      roughness: 0.14,
      metalness: 0.35,
    });

    this.tireMat = new THREE.MeshStandardMaterial({
      color: 0x1e2229,
      roughness: 0.9,
      metalness: 0.05,
    });

    this.hubcapMat = new THREE.MeshStandardMaterial({
      color: 0xdbe4ee,
      roughness: 0.3,
      metalness: 0.55,
    });

    this.chromeMat = new THREE.MeshStandardMaterial({
      color: 0xe9eff5,
      roughness: 0.22,
      metalness: 0.78,
    });
  }

  public standard(
    color: number,
    roughness = 0.62,
    metalness = 0.06,
    emissive = 0x000000,
    emissiveIntensity = 0,
  ): THREE.MeshStandardMaterial {
    const key = `${color}_${roughness.toFixed(2)}_${metalness.toFixed(2)}_${emissive}_${emissiveIntensity.toFixed(2)}`;
    let mat = this.standardCache.get(key);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        roughness,
        metalness,
        emissive,
        emissiveIntensity,
      });
      this.standardCache.set(key, mat);
    }
    return mat;
  }

  public basic(color: number, opacity = 1): THREE.MeshBasicMaterial {
    const key = `${color}_${opacity.toFixed(2)}`;
    let mat = this.basicCache.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({
        color,
        transparent: opacity < 1,
        opacity,
      });
      this.basicCache.set(key, mat);
    }
    return mat;
  }

  public updateTimeEffects(dt: number, duskFactor: number): void {
    this.emergencyPhase += dt * 11.0;

    this.headlightLensMat.emissiveIntensity = 0.35 + duskFactor * 1.9;
    this.headlightBeamMat.opacity =
      duskFactor > 0.1 ? (duskFactor - 0.1) * 0.42 : 0.0;
    this.taillightMat.emissiveIntensity = 0.45 + duskFactor * 1.1;
    this.streetlampBulbMat.emissiveIntensity = 0.15 + duskFactor * 2.2;
    this.streetlampPoolMat.opacity =
      duskFactor > 0.18 ? (duskFactor - 0.18) * 0.42 : 0.0;
    this.windowDuskMat.emissiveIntensity =
      duskFactor > 0.2 ? (duskFactor - 0.2) * 1.4 : 0.0;
    this.taxiSignMat.emissiveIntensity = 0.4 + duskFactor * 1.4;

    const neonIntensity = 0.25 + duskFactor * 1.85;
    for (const mat of this.neonSignMats) {
      mat.emissiveIntensity = neonIntensity;
    }

    const strobe = Math.sin(this.emergencyPhase) > 0;
    this.policeRedMat.emissiveIntensity = strobe ? 2.4 : 0.15;
    this.policeBlueMat.emissiveIntensity = strobe ? 0.15 : 2.4;
    this.amberBeaconMat.emissiveIntensity =
      0.4 + (0.5 + 0.5 * Math.sin(this.emergencyPhase * 0.55)) * 1.6;
  }

  public dispose(): void {
    for (const t of this.textures) t.dispose();
    for (const m of this.standardCache.values()) m.dispose();
    for (const m of this.basicCache.values()) m.dispose();
    this.headlightLensMat.dispose();
    this.headlightBeamMat.dispose();
    this.taillightMat.dispose();
    this.brakeLightMat.dispose();
    this.streetlampBulbMat.dispose();
    this.streetlampPoolMat.dispose();
    this.contactShadowMat.dispose();
    this.vehicleAoMat.dispose();
    this.astroHelmetMat.dispose();
    this.shieldBubbleMat.dispose();
    this.magnetRingMat.dispose();
    this.windowDuskMat.dispose();
    this.taxiSignMat.dispose();
    this.policeRedMat.dispose();
    this.policeBlueMat.dispose();
    this.amberBeaconMat.dispose();
    for (const m of this.neonSignMats) m.dispose();
    this.sidewalkTileMat.dispose();
    this.boomStripeMat.dispose();
    this.crosswalkStripMat.dispose();
    this.roadDashStripMat.dispose();
    this.highwayYellowStripMat.dispose();
    this.railSleepersStripMat.dispose();
    this.taxiStripeMat.dispose();
    this.glassMat.dispose();
    this.tireMat.dispose();
    this.hubcapMat.dispose();
    this.chromeMat.dispose();
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    this.textures.push(tex);
    return tex;
  }
}
