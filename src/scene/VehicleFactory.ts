import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { VehicleArchetype, VehicleState } from '../game/types';
import { MaterialLibrary } from './MaterialLibrary';

/** Top surface height of asphalt road slabs in LaneView */
export const ROAD_TOP_Y = -0.06;

export interface VehicleView {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Object3D[];
  archetype: VehicleArchetype;
  taillightMesh: THREE.Mesh | null;
  isBraking: boolean;
}

interface MergedPart {
  geo: THREE.BufferGeometry;
  materialKind:
    | 'body'
    | 'white'
    | 'trim'
    | 'glass'
    | 'windowDusk'
    | 'chrome'
    | 'taxiStripe'
    | 'taxiSign'
    | 'redAccent'
    | 'cardboard'
    | 'headlight'
    | 'taillight'
    | 'policeRed'
    | 'policeBlue';
  castShadow?: boolean;
}

interface ArchetypeBlueprint {
  parts: MergedPart[];
  wheelXs: number[];
  wheelZHalf: number;
  wheelScale: number;
  beamX: number;
  aoLength: number;
  aoWidth: number;
}

function box(
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  rotZ = 0,
): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rotZ !== 0) g.rotateZ(rotZ);
  g.translate(x, y, z);
  return g;
}

function cyl(
  rt: number,
  rb: number,
  h: number,
  seg: number,
  x: number,
  y: number,
  z: number,
): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg);
  g.translate(x, y, z);
  return g;
}

function mergeGroup(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geos.map((g) => (g.index ? g.toNonIndexed() : g));
  const merged = mergeGeometries(normalized, false);
  for (const g of geos) g.dispose();
  for (const g of normalized) {
    if (!geos.includes(g)) g.dispose();
  }
  return merged;
}

function createWheelTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#1e2229';
    ctx.fillRect(0, 0, 64, 64);
    ctx.beginPath();
    ctx.arc(32, 32, 16, 0, Math.PI * 2);
    ctx.fillStyle = '#dbe4ee';
    ctx.fill();
    // Subtle spokes so wheel spin reads vividly in motion!
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      ctx.beginPath();
      ctx.moveTo(32 - Math.cos(a) * 14, 32 - Math.sin(a) * 14);
      ctx.lineTo(32 + Math.cos(a) * 14, 32 + Math.sin(a) * 14);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(32, 32, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = '#334155';
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * High-performance pooled VehicleFactory:
 * - Pre-bakes merged static geometries per archetype (~70-80% fewer draw calls!)
 * - Single-mesh textured spoked wheels (visually readable spin at half the draw cost)
 * - Flush asphalt wheel grounding + soft under-chassis AO contact shadow
 * - Soft conical dusk headlight beam + immediate crash braking nose-dive
 * - Pooled 3-car articulated Light-Rail Tram with pantograph (zero GPU leaks)
 */
export class VehicleFactory {
  private readonly mats: MaterialLibrary;
  private readonly pools = new Map<string, VehicleView[]>();
  private readonly tramPool: THREE.Group[] = [];
  private readonly blueprints = new Map<Exclude<VehicleArchetype, 'tram'>, ArchetypeBlueprint>();

  private readonly wheelGeo: THREE.CylinderGeometry;
  private readonly wheelCapTex: THREE.CanvasTexture;
  private readonly wheelMats: THREE.MeshStandardMaterial[];
  private readonly beamGeo = new THREE.PlaneGeometry(3.4, 1.45).rotateX(-Math.PI / 2);
  private readonly aoPlaneGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly tramSharedGeos: THREE.BufferGeometry[] = [];

  constructor(mats: MaterialLibrary) {
    this.mats = mats;

    this.wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 12);
    this.wheelGeo.rotateX(Math.PI / 2);

    this.wheelCapTex = createWheelTexture();
    const capMat = new THREE.MeshStandardMaterial({
      map: this.wheelCapTex,
      roughness: 0.45,
      metalness: 0.35,
    });
    // Cylinder material groups: 0 = tread, 1 = +Z face, 2 = -Z face
    this.wheelMats = [this.mats.tireMat, capMat, capMat];

    this.buildAllBlueprints();
  }

  public acquire(state: VehicleState): VehicleView {
    const key = `${state.archetype}_${state.colorHex}`;
    const bucket = this.pools.get(key);
    let view = bucket?.pop();
    if (!view) {
      view = this.instantiateVehicle(
        state.archetype === 'tram' ? 'hatchback' : state.archetype,
        state.colorHex,
      );
    }
    view.group.visible = true;
    view.bodyPivot.rotation.set(0, 0, 0);
    view.bodyPivot.position.set(0, 0, 0);
    if (view.isBraking && view.taillightMesh) {
      view.taillightMesh.material = this.mats.taillightMat;
      view.isBraking = false;
    }
    return view;
  }

  public release(view: VehicleView, colorHex: number): void {
    view.group.visible = false;
    if (view.group.parent) {
      view.group.parent.remove(view.group);
    }
    const key = `${view.archetype}_${colorHex}`;
    let bucket = this.pools.get(key);
    if (!bucket) {
      bucket = [];
      this.pools.set(key, bucket);
    }
    if (bucket.length < 24) {
      bucket.push(view);
    }
  }

  public acquireTram(): THREE.Group {
    const pooled = this.tramPool.pop();
    if (pooled) {
      pooled.visible = false;
      return pooled;
    }
    return this.buildTramMesh();
  }

  public releaseTram(tram: THREE.Group): void {
    tram.visible = false;
    if (tram.parent) {
      tram.parent.remove(tram);
    }
    if (this.tramPool.length < 6) {
      this.tramPool.push(tram);
    }
  }

  /**
   * Synchronizes interpolated position, off-screen frustum culling, wheel spin,
   * bouncy suspension, and immediate crash nose-dive braking.
   */
  public syncVehicleView(
    view: VehicleView,
    state: VehicleState,
    interpX: number,
    z: number,
    cullHalfWidth: number,
    cameraFocusX: number,
  ): void {
    const visible = Math.abs(interpX - cameraFocusX) <= cullHalfWidth + state.length;
    view.group.visible = visible;
    if (!visible) return;

    view.group.position.set(interpX, ROAD_TOP_Y, z);
    view.group.rotation.y = state.direction === 1 ? 0 : Math.PI;

    const bounce = Math.sin(state.bobPhase) * 0.028;
    view.bodyPivot.position.y = bounce;

    const braking = state.brakingTimer > 0;
    if (braking) {
      // Immediate sharp brake nose-dive upon collision with smooth elastic recovery
      const dur = Math.max(0.2, state.brakingDuration || 0.85);
      const progress = Math.max(0, Math.min(1, 1 - state.brakingTimer / dur));
      const dive = Math.sin(Math.pow(progress, 0.5) * Math.PI) * 0.16;
      view.bodyPivot.rotation.z = -dive;
    } else {
      view.bodyPivot.rotation.z = Math.cos(state.bobPhase * 0.7) * 0.011;
    }

    if (braking !== view.isBraking) {
      view.isBraking = braking;
      if (view.taillightMesh) {
        view.taillightMesh.material = braking
          ? this.mats.brakeLightMat
          : this.mats.taillightMat;
      }
    }

    for (const w of view.wheels) {
      w.rotation.z = -state.wheelAngle;
    }
  }

  public dispose(): void {
    for (const bp of this.blueprints.values()) {
      for (const p of bp.parts) p.geo.dispose();
    }
    this.blueprints.clear();
    for (const g of this.tramSharedGeos) g.dispose();
    this.tramSharedGeos.length = 0;
    this.wheelGeo.dispose();
    this.wheelCapTex.dispose();
    this.wheelMats[1].dispose();
    this.beamGeo.dispose();
    this.aoPlaneGeo.dispose();
    this.pools.clear();
    this.tramPool.length = 0;
  }

  private instantiateVehicle(
    archetype: Exclude<VehicleArchetype, 'tram'>,
    colorHex: number,
  ): VehicleView {
    const bp = this.blueprints.get(archetype)!;
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    const bodyMat = this.mats.standard(colorHex, 0.36, 0.14);
    const trimMat = this.mats.standard(0x27303f, 0.68, 0.15);
    const whiteMat = this.mats.standard(0xf8fafc, 0.34, 0.1);
    const redMat = this.mats.standard(0xe63946, 0.35, 0.08);
    const cardboardMat = this.mats.standard(0xd4a373, 0.8, 0.02);

    let taillightMesh: THREE.Mesh | null = null;

    for (const part of bp.parts) {
      let mat: THREE.Material;
      switch (part.materialKind) {
        case 'body':
          mat = bodyMat;
          break;
        case 'white':
          mat = whiteMat;
          break;
        case 'trim':
          mat = trimMat;
          break;
        case 'glass':
          mat = this.mats.glassMat;
          break;
        case 'windowDusk':
          mat = this.mats.windowDuskMat;
          break;
        case 'chrome':
          mat = this.mats.chromeMat;
          break;
        case 'taxiStripe':
          mat = this.mats.taxiStripeMat;
          break;
        case 'taxiSign':
          mat = this.mats.taxiSignMat;
          break;
        case 'redAccent':
          mat = redMat;
          break;
        case 'cardboard':
          mat = cardboardMat;
          break;
        case 'headlight':
          mat = this.mats.headlightLensMat;
          break;
        case 'taillight':
          mat = this.mats.taillightMat;
          break;
        case 'policeRed':
          mat = this.mats.policeRedMat;
          break;
        case 'policeBlue':
          mat = this.mats.policeBlueMat;
          break;
      }

      const mesh = new THREE.Mesh(part.geo, mat);
      if (part.castShadow) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
      if (part.materialKind === 'taillight') {
        taillightMesh = mesh;
      }
      bodyPivot.add(mesh);
    }

    // Soft conical ground headlight beam (flush on road at y = 0.015)
    const beam = new THREE.Mesh(this.beamGeo, this.mats.headlightBeamMat);
    beam.position.set(bp.beamX, 0.015, 0);
    bodyPivot.add(beam);

    // Soft under-chassis AO contact shadow grounding vehicle to asphalt
    const ao = new THREE.Mesh(this.aoPlaneGeo, this.mats.vehicleAoMat);
    ao.scale.set(bp.aoLength, 1, bp.aoWidth);
    ao.position.set(0, 0.008, 0);
    group.add(ao);

    // Single-draw spoked wheels resting flush at y = 0.28 * wheelScale
    const wheels: THREE.Object3D[] = [];
    for (const wx of bp.wheelXs) {
      for (const side of [-1, 1]) {
        const w = new THREE.Mesh(this.wheelGeo, this.wheelMats);
        w.scale.setScalar(bp.wheelScale);
        w.position.set(wx, 0.28 * bp.wheelScale, side * bp.wheelZHalf);
        group.add(w);
        wheels.push(w);
      }
    }

    return {
      group,
      bodyPivot,
      wheels,
      archetype,
      taillightMesh,
      isBraking: false,
    };
  }

  private buildAllBlueprints(): void {
    const makeLightPair = (x: number, y: number, zHalf: number) =>
      mergeGroup([
        box(0.1, 0.17, 0.22, x, y, -zHalf),
        box(0.1, 0.17, 0.22, x, y, zHalf),
      ]);

    // 1. Hatchback, Taxi, Police (beveled layered hood + slanted cabin glass)
    for (const kind of ['hatchback', 'taxi', 'police'] as const) {
      const len = kind === 'hatchback' ? 2.48 : 2.92;
      const w = 1.32;
      const cabLen = len * 0.54;
      const parts: MergedPart[] = [];

      const bodyBoxes = [
        box(len, 0.48, w, 0, 0.5, 0),
        box(len * 0.86, 0.12, w - 0.08, 0.06, 0.77, 0), // chamfered upper shoulder
      ];
      if (kind !== 'police') {
        bodyBoxes.push(box(cabLen, 0.44, w - 0.18, -0.14, 1.04, 0));
      }
      parts.push({ geo: mergeGroup(bodyBoxes), materialKind: 'body', castShadow: true });

      if (kind === 'police') {
        parts.push({
          geo: mergeGroup([
            box(1.18, 0.44, w + 0.03, -0.1, 0.52, 0),
            box(cabLen, 0.44, w - 0.18, -0.14, 1.04, 0),
          ]),
          materialKind: 'white',
          castShadow: true,
        });
        parts.push({
          geo: box(0.24, 0.15, 0.42, -0.1, 1.33, -0.22),
          materialKind: 'policeRed',
        });
        parts.push({
          geo: box(0.24, 0.15, 0.42, -0.1, 1.33, 0.22),
          materialKind: 'policeBlue',
        });
      }

      if (kind === 'taxi') {
        parts.push({
          geo: box(len + 0.03, 0.15, w + 0.03, 0, 0.52, 0),
          materialKind: 'taxiStripe',
        });
        parts.push({
          geo: box(0.36, 0.19, 0.52, -0.1, 1.35, 0),
          materialKind: 'taxiSign',
        });
      }

      // Bumpers & side mirrors
      parts.push({
        geo: mergeGroup([
          box(0.14, 0.2, w + 0.05, len * 0.5 + 0.02, 0.34, 0),
          box(0.14, 0.2, w + 0.05, -len * 0.5 - 0.02, 0.34, 0),
          box(0.12, 0.1, 0.14, 0.34, 0.86, w * 0.52),
          box(0.12, 0.1, 0.14, 0.34, 0.86, -w * 0.52),
        ]),
        materialKind: 'trim',
      });

      // Recessed cabin windows + slanted front windshield feel
      parts.push({
        geo: mergeGroup([
          box(cabLen + 0.04, 0.32, w - 0.3, -0.14, 1.03, 0),
          box(cabLen - 0.26, 0.3, w - 0.14, -0.14, 1.03, 0),
        ]),
        materialKind: 'glass',
      });

      parts.push({
        geo: makeLightPair(len * 0.5 + 0.02, 0.52, w * 0.34),
        materialKind: 'headlight',
      });
      parts.push({
        geo: makeLightPair(-len * 0.5 - 0.02, 0.52, w * 0.34),
        materialKind: 'taillight',
      });

      this.blueprints.set(kind, {
        parts,
        wheelXs: [-len * 0.31, len * 0.31],
        wheelZHalf: w * 0.5,
        wheelScale: 1.0,
        beamX: len * 0.5 + 1.75,
        aoLength: len + 0.45,
        aoWidth: w + 0.35,
      });
    }

    // 2. Sports Coupe (sleek wedge nose, racing stripe, rear spoiler, twin exhaust)
    {
      const len = 3.08;
      const w = 1.42;
      const parts: MergedPart[] = [
        {
          geo: mergeGroup([
            box(len, 0.42, w, 0, 0.42, 0),
            box(len * 0.85, 0.1, w - 0.1, -0.05, 0.65, 0),
            box(0.92, 0.09, w - 0.24, -0.22, 0.99, 0),
          ]),
          materialKind: 'body',
          castShadow: true,
        },
        {
          geo: box(len + 0.02, 0.44, 0.24, 0, 0.43, 0),
          materialKind: 'white',
        },
        {
          geo: mergeGroup([
            box(1.3, 0.34, w - 0.24, -0.18, 0.8, 0),
            box(0.32, 0.3, w - 0.28, 0.42, 0.76, 0, -0.38), // sleek sloped windshield
          ]),
          materialKind: 'glass',
          castShadow: true,
        },
        {
          geo: mergeGroup([
            box(0.28, 0.07, w + 0.06, -len * 0.44, 0.92, 0),
            box(0.12, 0.28, 0.07, -len * 0.44, 0.76, -0.42),
            box(0.12, 0.28, 0.07, -len * 0.44, 0.76, 0.42),
            box(0.12, 0.18, w + 0.04, len * 0.5 + 0.02, 0.3, 0),
          ]),
          materialKind: 'trim',
        },
        {
          geo: makeLightPair(len * 0.5 + 0.02, 0.44, w * 0.35),
          materialKind: 'headlight',
        },
        {
          geo: makeLightPair(-len * 0.5 - 0.02, 0.44, w * 0.35),
          materialKind: 'taillight',
        },
      ];
      this.blueprints.set('sports', {
        parts,
        wheelXs: [-0.96, 0.96],
        wheelZHalf: w * 0.5,
        wheelScale: 0.96,
        beamX: len * 0.5 + 1.75,
        aoLength: len + 0.45,
        aoWidth: w + 0.35,
      });
    }

    // 3. Courier Van & City Ambulance (layered cab nose + roof gear / cross)
    for (const kind of ['van', 'ambulance'] as const) {
      const len = kind === 'ambulance' ? 3.68 : 3.48;
      const w = 1.44;
      const parts: MergedPart[] = [
        {
          geo: mergeGroup([
            box(len - 0.35, 1.12, w, -0.15, 0.88, 0),
            box(0.6, 0.74, w - 0.06, len * 0.5 - 0.26, 0.68, 0),
            box(len - 0.55, 0.08, w - 0.14, -0.18, 1.47, 0),
          ]),
          materialKind: 'body',
          castShadow: true,
        },
        {
          geo: mergeGroup([
            box(0.42, 0.44, w - 0.18, len * 0.34, 1.12, 0),
            box(0.65, 0.38, w + 0.03, len * 0.24, 1.12, 0),
          ]),
          materialKind: 'glass',
        },
        {
          geo: mergeGroup([
            box(0.14, 0.22, w + 0.05, len * 0.5 + 0.04, 0.36, 0),
            box(0.14, 0.22, w + 0.05, -len * 0.5 - 0.02, 0.36, 0),
          ]),
          materialKind: 'trim',
        },
        {
          geo: makeLightPair(len * 0.5 + 0.04, 0.56, w * 0.35),
          materialKind: 'headlight',
        },
        {
          geo: makeLightPair(-len * 0.5 - 0.02, 0.56, w * 0.35),
          materialKind: 'taillight',
        },
      ];

      if (kind === 'ambulance') {
        parts.push({
          geo: mergeGroup([
            box(len + 0.04, 0.2, w + 0.04, -0.04, 0.72, 0),
            box(0.54, 0.18, w + 0.06, -0.45, 1.1, 0),
            box(0.18, 0.54, w + 0.06, -0.45, 1.1, 0),
          ]),
          materialKind: 'redAccent',
        });
        parts.push({
          geo: box(0.28, 0.18, 0.38, len * 0.25, 1.56, -0.32),
          materialKind: 'policeRed',
        });
        parts.push({
          geo: box(0.28, 0.18, 0.38, len * 0.25, 1.56, 0.32),
          materialKind: 'headlight',
        });
      } else {
        parts.push({
          geo: mergeGroup([
            box(0.86, 0.34, 0.86, -0.45, 1.66, 0.1),
            box(0.54, 0.24, 0.54, 0.32, 1.61, -0.16),
          ]),
          materialKind: 'cardboard',
          castShadow: true,
        });
      }

      this.blueprints.set(kind, {
        parts,
        wheelXs: [-len * 0.32, len * 0.31],
        wheelZHalf: w * 0.5,
        wheelScale: 1.06,
        beamX: len * 0.5 + 1.75,
        aoLength: len + 0.45,
        aoWidth: w + 0.35,
      });
    }

    // 4. City Bus (panoramic dusk-glow windows, roof AC pods)
    {
      const len = 6.0;
      const w = 1.52;
      const winGeos: THREE.BufferGeometry[] = [];
      for (let wx = -2.1; wx <= 2.1; wx += 1.05) {
        winGeos.push(box(0.82, 0.54, w + 0.05, wx, 1.32, 0));
      }
      const parts: MergedPart[] = [
        {
          geo: box(len, 1.54, w, 0, 1.08, 0),
          materialKind: 'body',
          castShadow: true,
        },
        {
          geo: mergeGroup([
            box(len + 0.04, 0.22, w + 0.04, 0, 0.68, 0),
            box(1.1, 0.18, 0.92, -1.2, 1.94, 0),
            box(1.1, 0.18, 0.92, 1.1, 1.94, 0),
          ]),
          materialKind: 'white',
        },
        {
          geo: mergeGroup(winGeos),
          materialKind: 'windowDusk',
        },
        {
          geo: box(0.14, 0.68, w - 0.18, len * 0.5 + 0.01, 1.28, 0),
          materialKind: 'glass',
        },
        {
          geo: mergeGroup([
            box(0.14, 0.24, w + 0.06, len * 0.5 + 0.02, 0.38, 0),
            box(0.14, 0.24, w + 0.06, -len * 0.5 - 0.02, 0.38, 0),
          ]),
          materialKind: 'trim',
        },
        {
          geo: makeLightPair(len * 0.5 + 0.02, 0.58, w * 0.38),
          materialKind: 'headlight',
        },
        {
          geo: makeLightPair(-len * 0.5 - 0.02, 0.58, w * 0.38),
          materialKind: 'taillight',
        },
      ];
      this.blueprints.set('bus', {
        parts,
        wheelXs: [-2.0, 2.0],
        wheelZHalf: w * 0.5,
        wheelScale: 1.15,
        beamX: len * 0.5 + 1.8,
        aoLength: len + 0.5,
        aoWidth: w + 0.38,
      });
    }

    // 5. Semi-Truck (detailed tractor cab, chrome exhaust stacks, cargo trailer)
    {
      const w = 1.56;
      const parts: MergedPart[] = [
        {
          geo: box(5.1, 1.88, w, -1.12, 1.34, 0),
          materialKind: 'body',
          castShadow: true,
        },
        {
          geo: mergeGroup([
            box(1.85, 1.52, w - 0.08, 2.55, 1.08, 0),
            box(0.76, 0.84, w - 0.16, 3.45, 0.74, 0),
          ]),
          materialKind: 'white',
          castShadow: true,
        },
        {
          geo: box(0.24, 0.54, w - 0.24, 3.42, 1.38, 0),
          materialKind: 'glass',
        },
        {
          geo: mergeGroup([
            cyl(0.06, 0.06, 1.45, 8, 1.62, 1.42, -0.62),
            cyl(0.06, 0.06, 1.45, 8, 1.62, 1.42, 0.62),
            box(0.12, 0.26, w - 0.14, 3.85, 0.44, 0), // chrome grille bumper
          ]),
          materialKind: 'chrome',
        },
        {
          geo: makeLightPair(3.84, 0.58, w * 0.38),
          materialKind: 'headlight',
        },
        {
          geo: makeLightPair(-3.68, 0.58, w * 0.38),
          materialKind: 'taillight',
        },
      ];
      this.blueprints.set('semi', {
        parts,
        wheelXs: [-2.9, -1.9, 1.6, 3.1],
        wheelZHalf: w * 0.5,
        wheelScale: 1.16,
        beamX: 5.55,
        aoLength: 7.7,
        aoWidth: w + 0.4,
      });
    }
  }

  /**
   * Builds a pooled, draw-call-batched 3-car modern articulated city light-rail tram
   * with rooftop pantograph and glowing windows.
   */
  private buildTramMesh(): THREE.Group {
    const group = new THREE.Group();
    const carLen = 8.1;
    const offsets = [-8.6, 0, 8.6];

    const hullGeos: THREE.BufferGeometry[] = [];
    const stripeGeos: THREE.BufferGeometry[] = [];
    const roofGeos: THREE.BufferGeometry[] = [];
    const winGeos: THREE.BufferGeometry[] = [];
    const glassGeos: THREE.BufferGeometry[] = [];
    const headGeos: THREE.BufferGeometry[] = [];
    const tailGeos: THREE.BufferGeometry[] = [];

    for (let i = 0; i < offsets.length; i++) {
      const ox = offsets[i];
      hullGeos.push(box(carLen, 1.82, 1.56, ox, 1.12, 0));
      stripeGeos.push(box(carLen + 0.04, 0.34, 1.6, ox, 0.66, 0));
      roofGeos.push(box(carLen - 0.3, 0.18, 1.38, ox, 2.1, 0));

      for (let wx = -2.7; wx <= 2.7; wx += 1.8) {
        winGeos.push(box(1.3, 0.66, 1.62, ox + wx, 1.38, 0));
      }

      if (i === 2 || i === 0) {
        const sign = i === 2 ? 1 : -1;
        glassGeos.push(
          box(0.22, 0.85, 1.32, ox + sign * (carLen * 0.5 + 0.01), 1.36, 0, -sign * 0.14),
        );
        for (const lz of [-0.42, 0.42]) {
          const lg = box(0.12, 0.22, 0.26, ox + sign * (carLen * 0.5 + 0.04), 0.7, lz);
          if (sign === 1) headGeos.push(lg);
          else tailGeos.push(lg);
        }
      }
    }

    // Articulated bellows connectors + lower bogie skirts + rooftop pantograph on center car
    const trimGeos = [
      box(0.65, 1.65, 1.32, -4.3, 1.1, 0),
      box(0.65, 1.65, 1.32, 4.3, 1.1, 0),
      box(24.6, 0.26, 1.38, 0, 0.15, 0),
      // Pantograph diamond frame
      box(0.08, 0.68, 0.08, -0.35, 2.46, 0, -0.55),
      box(0.08, 0.68, 0.08, 0.35, 2.46, 0, 0.55),
      box(0.14, 0.07, 1.15, 0, 2.74, 0),
    ];

    const addBatched = (
      geos: THREE.BufferGeometry[],
      mat: THREE.Material,
      shadow = false,
    ) => {
      const merged = mergeGroup(geos);
      this.tramSharedGeos.push(merged);
      const m = new THREE.Mesh(merged, mat);
      if (shadow) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
      group.add(m);
    };

    addBatched(hullGeos, this.mats.standard(0xf1f5f9, 0.35, 0.15), true);
    addBatched(stripeGeos, this.mats.standard(0xe63946, 0.35, 0.1));
    addBatched(roofGeos, this.mats.standard(0x94a3b8, 0.5, 0.2));
    addBatched(winGeos, this.mats.windowDuskMat);
    addBatched(glassGeos, this.mats.glassMat);
    addBatched(headGeos, this.mats.headlightLensMat);
    addBatched(tailGeos, this.mats.taillightMat);
    addBatched(trimGeos, this.mats.standard(0x334155, 0.72, 0.15));

    const tramBeamGeo = new THREE.PlaneGeometry(6.4, 2.3).rotateX(-Math.PI / 2);
    this.tramSharedGeos.push(tramBeamGeo);
    const tramBeam = new THREE.Mesh(tramBeamGeo, this.mats.headlightBeamMat);
    tramBeam.position.set(15.9, 0.08, 0);
    group.add(tramBeam);

    return group;
  }
}
