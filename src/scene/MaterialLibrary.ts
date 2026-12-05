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
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

/**
 * Centralized shared material & procedural texture registry.
 * Minimizes GPU state changes and enables instant dusk-factor updates
 * across all headlights, streetlamps, and glowing windows in O(1) time.
 */
export class MaterialLibrary {
  private standardCache = new Map<string, THREE.MeshStandardMaterial>();
  private basicCache = new Map<string, THREE.MeshBasicMaterial>();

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

  // Shared road / sidewalk / prop textured materials
  public readonly sidewalkTileMat: THREE.MeshStandardMaterial;
  public readonly boomStripeMat: THREE.MeshStandardMaterial;
  public readonly crosswalkStripeMat: THREE.MeshStandardMaterial;
  public readonly roadDashMat: THREE.MeshStandardMaterial;
  public readonly highwayYellowMat: THREE.MeshStandardMaterial;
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

    this.headlightBeamMat = new THREE.MeshBasicMaterial({
      color: 0xfff0b3,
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

    this.streetlampPoolMat = new THREE.MeshBasicMaterial({
      color: 0xffd97d,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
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

    const sidewalkTex = createCanvasTexture(
      128,
      128,
      (ctx, w, h) => {
        ctx.fillStyle = '#d3dae3';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = '#b8c2cf';
        ctx.lineWidth = 4;
        ctx.strokeRect(2, 2, w - 4, h - 4);
        ctx.beginPath();
        ctx.moveTo(w / 2, 0);
        ctx.lineTo(w / 2, h);
        ctx.stroke();
      },
      24,
      1,
    );

    this.sidewalkTileMat = new THREE.MeshStandardMaterial({
      map: sidewalkTex,
      roughness: 0.88,
      metalness: 0.02,
    });

    const boomTex = createCanvasTexture(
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
    );
    this.boomStripeMat = new THREE.MeshStandardMaterial({
      map: boomTex,
      roughness: 0.45,
    });

    this.crosswalkStripeMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      roughness: 0.72,
    });

    this.roadDashMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.78,
    });

    this.highwayYellowMat = new THREE.MeshStandardMaterial({
      color: 0xffc300,
      roughness: 0.65,
    });

    const taxiTex = createCanvasTexture(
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
    );
    this.taxiStripeMat = new THREE.MeshStandardMaterial({
      map: taxiTex,
      roughness: 0.4,
    });

    this.glassMat = new THREE.MeshStandardMaterial({
      color: 0x2c3e50,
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

  /**
   * Updates shared emissive lights & beacons each frame based on current dusk factor.
   */
  public updateTimeEffects(dt: number, duskFactor: number): void {
    this.emergencyPhase += dt * 11.0;

    // Headlights & streetlamps smoothly brighten as evening sets in
    this.headlightLensMat.emissiveIntensity = 0.35 + duskFactor * 1.9;
    this.headlightBeamMat.opacity = duskFactor > 0.1 ? (duskFactor - 0.1) * 0.28 : 0.0;
    this.taillightMat.emissiveIntensity = 0.45 + duskFactor * 1.1;
    this.streetlampBulbMat.emissiveIntensity = 0.15 + duskFactor * 2.2;
    this.streetlampPoolMat.opacity = duskFactor > 0.18 ? (duskFactor - 0.18) * 0.32 : 0.0;
    this.windowDuskMat.emissiveIntensity = duskFactor > 0.2 ? (duskFactor - 0.2) * 1.4 : 0.0;
    this.taxiSignMat.emissiveIntensity = 0.4 + duskFactor * 1.4;

    const neonIntensity = 0.25 + duskFactor * 1.85;
    for (const mat of this.neonSignMats) {
      mat.emissiveIntensity = neonIntensity;
    }

    // Alternating police / ambulance strobe & construction beacon pulse
    const strobe = Math.sin(this.emergencyPhase) > 0;
    this.policeRedMat.emissiveIntensity = strobe ? 2.4 : 0.15;
    this.policeBlueMat.emissiveIntensity = strobe ? 0.15 : 2.4;
    this.amberBeaconMat.emissiveIntensity =
      0.4 + (0.5 + 0.5 * Math.sin(this.emergencyPhase * 0.55)) * 1.6;
  }
}
