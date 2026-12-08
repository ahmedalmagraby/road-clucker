import * as THREE from 'three';
import {
  PLAYABLE_MAX_COL,
  PLAYABLE_MIN_COL,
  TILE_SIZE,
  WORLD_MAX_COL,
  WORLD_MIN_COL,
} from '../game/constants';
import type { CollectibleState, LaneData, LaneProp } from '../game/types';
import { ZONES } from '../game/zones';
import { CollectibleFactory } from './CollectibleFactory';
import { MaterialLibrary } from './MaterialLibrary';
import { VehicleFactory, type VehicleView } from './VehicleFactory';

const ROW_SPAN = (WORLD_MAX_COL - WORLD_MIN_COL + 3) * TILE_SIZE;
const PLAYABLE_SPAN = (PLAYABLE_MAX_COL - PLAYABLE_MIN_COL + 1) * TILE_SIZE;

export interface ActiveLaneVisual {
  data: LaneData;
  group: THREE.Group;
  vehicleViews: Map<number, VehicleView>;
  collectibleMeshes: Map<number, THREE.Object3D>;
  tramMesh: THREE.Group | null;
  boomGates: THREE.Object3D[];
  railLightMatA: THREE.MeshStandardMaterial | null;
  railLightMatB: THREE.MeshStandardMaterial | null;
}

/**
 * High-performance pooled LaneViewBuilder:
 * - Zero per-row BufferGeometry allocations (100% shared geometries -> zero GPU leaks!)
 * - Single-quad textured road dashes, crosswalks, highway lines, and rail sleepers
 *   (cuts rail rows from ~93 draw calls to ~12, road rows from ~22 to ~3!)
 * - Grounded parked cars with 4 real wheels, prop rotation variety,
 *   playable boundary framing, and mobile-visible track-wide flashing rail LED strip!
 */
export class LaneViewBuilder {
  private readonly mats: MaterialLibrary;
  private readonly vehicleFactory: VehicleFactory;
  private readonly collectibleFactory: CollectibleFactory;

  // Shared pre-allocated geometries (disposed only on destroy)
  private readonly geos = {
    groundStrip: new THREE.BoxGeometry(ROW_SPAN, 0.34, TILE_SIZE),
    roadStrip: new THREE.BoxGeometry(ROW_SPAN, 0.24, TILE_SIZE),
    curbStrip: new THREE.BoxGeometry(ROW_SPAN, 0.08, 0.14),
    roadDashStrip: new THREE.PlaneGeometry(ROW_SPAN, 0.14).rotateX(-Math.PI / 2),
    highwayYellowStrip: new THREE.PlaneGeometry(ROW_SPAN, 0.28).rotateX(-Math.PI / 2),
    crosswalkStrip: new THREE.PlaneGeometry(PLAYABLE_SPAN * 0.56, TILE_SIZE * 0.72).rotateX(-Math.PI / 2),
    railSleepersStrip: new THREE.PlaneGeometry(ROW_SPAN, 1.56).rotateX(-Math.PI / 2),
    railBar: new THREE.BoxGeometry(ROW_SPAN, 0.09, 0.11),
    railTrackWarnStrip: new THREE.BoxGeometry(PLAYABLE_SPAN, 0.05, 0.14),
    outerBand: new THREE.PlaneGeometry(
      (PLAYABLE_MIN_COL - WORLD_MIN_COL + 1) * TILE_SIZE,
      TILE_SIZE,
    ).rotateX(-Math.PI / 2),
    // Rail gate parts
    gatePole: new THREE.CylinderGeometry(0.08, 0.1, 2.25, 8),
    gateHousing: new THREE.BoxGeometry(0.75, 0.28, 0.22),
    gateLamp: new THREE.SphereGeometry(0.11, 8, 8),
    gateArm: new THREE.BoxGeometry(3.4, 0.12, 0.12),
    // Props
    trunk: new THREE.CylinderGeometry(0.14, 0.2, 0.9, 7),
    canopy: new THREE.SphereGeometry(0.68, 10, 8),
    pineCone: new THREE.ConeGeometry(0.65, 1.35, 8),
    bushBody: new THREE.SphereGeometry(0.42, 10, 8),
    flowerDot: new THREE.SphereGeometry(0.08, 6, 6),
    lampPole: new THREE.CylinderGeometry(0.06, 0.09, 2.75, 8),
    lampArm: new THREE.BoxGeometry(0.65, 0.09, 0.09),
    lampBulb: new THREE.SphereGeometry(0.2, 10, 8),
    lampPool: new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2),
    benchSeat: new THREE.BoxGeometry(1.35, 0.12, 0.55),
    benchBack: new THREE.BoxGeometry(1.35, 0.44, 0.1),
    benchLeg: new THREE.BoxGeometry(0.1, 0.44, 0.5),
    hydrantBody: new THREE.CylinderGeometry(0.17, 0.21, 0.62, 10),
    hydrantCap: new THREE.SphereGeometry(0.18, 10, 8),
    hydrantNozzle: new THREE.CylinderGeometry(0.07, 0.07, 0.48, 8),
    coneBase: new THREE.BoxGeometry(0.62, 0.08, 0.62),
    coneBody: new THREE.ConeGeometry(0.24, 0.58, 8),
    coneStripe: new THREE.CylinderGeometry(0.11, 0.16, 0.14, 8),
    barrierWall: new THREE.BoxGeometry(1.5, 0.72, 0.56),
    barrierBeacon: new THREE.SphereGeometry(0.13, 8, 8),
    parkedBase: new THREE.BoxGeometry(1.55, 0.44, 1.05),
    parkedCab: new THREE.BoxGeometry(0.95, 0.36, 0.9),
    parkedWin: new THREE.BoxGeometry(0.98, 0.24, 0.82),
    parkedWheel: new THREE.CylinderGeometry(0.19, 0.19, 0.14, 10).rotateX(Math.PI / 2),
    awningFacade: new THREE.BoxGeometry(1.75, 2.6, 1.65),
    awningWin: new THREE.BoxGeometry(1.2, 0.95, 1.7),
    awningCanopy: new THREE.BoxGeometry(1.82, 0.25, 1.95),
    neonFrame: new THREE.BoxGeometry(1.5, 3.0, 1.4),
    neonPanel: new THREE.BoxGeometry(1.18, 0.75, 1.46),
    neonStrip: new THREE.BoxGeometry(1.3, 0.14, 1.46),
    fencePicket: new THREE.BoxGeometry(0.18, 0.85, 0.1),
    fenceRail: new THREE.BoxGeometry(1.45, 0.12, 0.08),
    bollard: new THREE.CylinderGeometry(0.11, 0.13, 0.72, 8),
  };

  constructor(
    mats: MaterialLibrary,
    vehicleFactory: VehicleFactory,
    collectibleFactory: CollectibleFactory,
  ) {
    this.mats = mats;
    this.vehicleFactory = vehicleFactory;
    this.collectibleFactory = collectibleFactory;
  }

  public createVisual(lane: LaneData): ActiveLaneVisual {
    const group = new THREE.Group();
    const z = -lane.row * TILE_SIZE;
    group.position.set(0, 0, z);

    const palette = ZONES[lane.zone];
    const boomGates: THREE.Object3D[] = [];
    let railLightMatA: THREE.MeshStandardMaterial | null = null;
    let railLightMatB: THREE.MeshStandardMaterial | null = null;
    let tramMesh: THREE.Group | null = null;

    if (lane.type === 'median') {
      const grassColor =
        lane.row % 2 === 0
          ? palette.medianHex
          : this.shadeHex(palette.medianHex, -0.05);
      const strip = new THREE.Mesh(
        this.geos.groundStrip,
        this.mats.standard(grassColor, 0.88, 0.02),
      );
      strip.position.y = -0.14;
      strip.receiveShadow = true;
      group.add(strip);

      this.addOuterShadowBands(group, 0.036, 0x0f172a, 0.14);
    } else if (lane.type === 'sidewalk') {
      const strip = new THREE.Mesh(
        this.geos.groundStrip,
        this.mats.sidewalkTileMat,
      );
      strip.position.y = -0.14;
      strip.receiveShadow = true;
      group.add(strip);

      const curbMat = this.mats.standard(0xb8c4d2, 0.78, 0.04);
      const curbF = new THREE.Mesh(this.geos.curbStrip, curbMat);
      curbF.position.set(0, 0.02, -TILE_SIZE * 0.48);
      const curbB = new THREE.Mesh(this.geos.curbStrip, curbMat);
      curbB.position.set(0, 0.02, TILE_SIZE * 0.48);
      group.add(curbF, curbB);

      this.addOuterShadowBands(group, 0.042, 0x0f172a, 0.16);
    } else if (lane.type === 'road') {
      const roadColor =
        lane.roadGroupIndex % 2 === 0
          ? palette.roadHex
          : this.shadeHex(palette.roadHex, 0.05);
      const strip = new THREE.Mesh(
        this.geos.roadStrip,
        this.mats.standard(roadColor, 0.86, 0.04),
      );
      strip.position.y = -0.18;
      strip.receiveShadow = true;
      group.add(strip);

      // Single-draw lane divider line (suppressed on crosswalk seams for clean graphics!)
      if (lane.roadGroupIndex > 0 && !lane.isCrosswalk) {
        const isCenterYellow =
          lane.isHighway &&
          lane.roadGroupIndex === Math.ceil(lane.roadGroupSize / 2);
        const divider = new THREE.Mesh(
          isCenterYellow ? this.geos.highwayYellowStrip : this.geos.roadDashStrip,
          isCenterYellow
            ? this.mats.highwayYellowStripMat
            : this.mats.roadDashStripMat,
        );
        divider.position.set(0, -0.054, TILE_SIZE * 0.5);
        group.add(divider);
      }

      // Single-draw pedestrian crosswalk zebra stripes
      if (lane.isCrosswalk) {
        const zebra = new THREE.Mesh(
          this.geos.crosswalkStrip,
          this.mats.crosswalkStripMat,
        );
        zebra.position.set(0, -0.052, 0);
        group.add(zebra);
      }

      // Playable boundary edge bollards on road shoulders so edges read clearly
      const bollardMat = this.mats.standard(0xff9f1c, 0.42, 0.1);
      for (const bx of [
        (PLAYABLE_MIN_COL - 0.65) * TILE_SIZE,
        (PLAYABLE_MAX_COL + 0.65) * TILE_SIZE,
      ]) {
        const post = new THREE.Mesh(this.geos.bollard, bollardMat);
        post.position.set(bx, 0.3, 0);
        group.add(post);
      }
    } else if (lane.type === 'rail') {
      const bed = new THREE.Mesh(
        this.geos.roadStrip,
        this.mats.standard(0x52525b, 0.94, 0.02),
      );
      bed.position.y = -0.17;
      bed.receiveShadow = true;
      group.add(bed);

      // Single-quad wooden sleepers strip (replaces 50 individual meshes!)
      const ties = new THREE.Mesh(
        this.geos.railSleepersStrip,
        this.mats.railSleepersStripMat,
      );
      ties.position.set(0, -0.044, 0);
      ties.receiveShadow = true;
      group.add(ties);

      for (const rz of [-0.46, 0.46]) {
        const rail = new THREE.Mesh(this.geos.railBar, this.mats.chromeMat);
        rail.position.set(0, 0.035, rz);
        group.add(rail);
      }

      railLightMatA = new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.12,
        roughness: 0.25,
      });
      railLightMatB = new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.12,
        roughness: 0.25,
      });

      // Mobile-visible track-wide flashing LED warning curbs across playable lanes!
      const ledFront = new THREE.Mesh(this.geos.railTrackWarnStrip, railLightMatA);
      ledFront.position.set(0, -0.02, 0.92);
      const ledBack = new THREE.Mesh(this.geos.railTrackWarnStrip, railLightMatB);
      ledBack.position.set(0, -0.02, -0.92);
      group.add(ledFront, ledBack);

      const gateCols = [PLAYABLE_MIN_COL - 0.65, PLAYABLE_MAX_COL + 0.65];
      const poleMat = this.mats.standard(0x64748b, 0.5, 0.4);
      const housingMat = this.mats.standard(0x1e2430, 0.55, 0.2);

      for (let i = 0; i < gateCols.length; i++) {
        const gx = gateCols[i] * TILE_SIZE;
        const postGroup = new THREE.Group();
        postGroup.position.set(gx, 0, 0.85);

        const pole = new THREE.Mesh(this.geos.gatePole, poleMat);
        pole.position.y = 1.12;
        pole.castShadow = true;
        postGroup.add(pole);

        const housing = new THREE.Mesh(this.geos.gateHousing, housingMat);
        housing.position.set(0, 2.02, 0);
        postGroup.add(housing);

        const lampA = new THREE.Mesh(this.geos.gateLamp, railLightMatA);
        lampA.position.set(-0.2, 2.02, 0.12);
        const lampB = new THREE.Mesh(this.geos.gateLamp, railLightMatB);
        lampB.position.set(0.2, 2.02, 0.12);
        postGroup.add(lampA, lampB);

        const gatePivot = new THREE.Group();
        gatePivot.position.set(0, 0.92, 0.1);
        const armDir = i === 0 ? 1 : -1;
        const arm = new THREE.Mesh(this.geos.gateArm, this.mats.boomStripeMat);
        arm.position.x = armDir * 1.65;
        gatePivot.add(arm);
        gatePivot.rotation.z = armDir * 1.35;
        postGroup.add(gatePivot);
        boomGates.push(gatePivot);

        group.add(postGroup);
      }

      // Pooled 3-car Light-Rail Tram (zero GPU leaks!)
      tramMesh = this.vehicleFactory.acquireTram();
      tramMesh.visible = false;
      group.add(tramMesh);
    }

    // Build props with randomized rotation (and smart inward aiming for lamps/signs)
    for (const prop of lane.props) {
      const propObj = this.buildPropMesh(prop);
      propObj.position.set(prop.col * TILE_SIZE, 0.03, 0);
      if (prop.kind === 'lamp') {
        propObj.rotation.y = prop.col > 0 ? Math.PI : 0;
      } else if (prop.kind === 'neonSign' || prop.kind === 'awning') {
        propObj.rotation.y = prop.col < 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      } else if (prop.kind !== 'bench' && prop.kind !== 'fence') {
        propObj.rotation.y = prop.rotationY;
      }
      group.add(propObj);
    }

    // Attach initial pooled vehicles
    const vehicleViews = new Map<number, VehicleView>();
    for (const v of lane.vehicles) {
      const view = this.vehicleFactory.acquire(v);
      this.vehicleFactory.syncVehicleView(view, v, v.x, 0, 26, 0);
      group.add(view.group);
      vehicleViews.set(v.id, view);
    }

    // Attach collectibles
    const collectibleMeshes = new Map<number, THREE.Object3D>();
    for (const item of lane.collectibles) {
      const mesh = this.createCollectibleMesh(item);
      group.add(mesh);
      collectibleMeshes.set(item.id, mesh);
    }

    return {
      data: lane,
      group,
      vehicleViews,
      collectibleMeshes,
      tramMesh,
      boomGates,
      railLightMatA,
      railLightMatB,
    };
  }

  public releaseVisual(visual: ActiveLaneVisual): void {
    for (const v of visual.data.vehicles) {
      const view = visual.vehicleViews.get(v.id);
      if (view) {
        this.vehicleFactory.release(view, v.colorHex);
      }
    }
    visual.vehicleViews.clear();
    visual.collectibleMeshes.clear();

    if (visual.tramMesh) {
      this.vehicleFactory.releaseTram(visual.tramMesh);
      visual.tramMesh = null;
    }

    visual.railLightMatA?.dispose();
    visual.railLightMatB?.dispose();
    if (visual.group.parent) {
      visual.group.parent.remove(visual.group);
    }
  }

  public updateVisual(
    visual: ActiveLaneVisual,
    elapsed: number,
    dt: number,
    interpAlpha: number,
    cullHalfWidth: number,
    cameraFocusX: number,
  ): void {
    const { data } = visual;

    // Sync moving road vehicles with smooth fixed-timestep interpolation & culling
    for (const v of data.vehicles) {
      const view = visual.vehicleViews.get(v.id);
      if (!view) continue;
      const wrapped = Math.abs(v.x - v.prevX) > 10;
      const rx = wrapped ? v.x : v.prevX + (v.x - v.prevX) * interpAlpha;
      this.vehicleFactory.syncVehicleView(view, v, rx, 0, cullHalfWidth, cameraFocusX);
    }

    // Animate collectibles
    for (const item of data.collectibles) {
      const mesh = visual.collectibleMeshes.get(item.id);
      if (!mesh) continue;
      if (item.collected) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const localZ = item.z - visual.group.position.z;
      mesh.position.set(
        item.x,
        0.58 + Math.sin(elapsed * 4.2 + item.id) * 0.14,
        localZ,
      );
      mesh.rotation.y = elapsed * (item.kind === 'corn' ? 2.4 : 3.2) + item.id;
    }

    // Animate City Rail Crossing (lowering gates, track-wide LED flashers, interpolated tram)
    if (data.rail && visual.tramMesh) {
      const r = data.rail;
      const warnOrActive = r.warningTimer > 0 || r.active;

      for (let i = 0; i < visual.boomGates.length; i++) {
        const armDir = i === 0 ? 1 : -1;
        const targetAngle = warnOrActive ? 0.04 * armDir : 1.35 * armDir;
        visual.boomGates[i].rotation.z +=
          (targetAngle - visual.boomGates[i].rotation.z) *
          (1 - Math.exp(-8.5 * dt));
      }

      if (visual.railLightMatA && visual.railLightMatB) {
        if (warnOrActive) {
          const pulse = Math.sin(elapsed * 16) > 0;
          visual.railLightMatA.emissiveIntensity = pulse ? 2.8 : 0.18;
          visual.railLightMatB.emissiveIntensity = pulse ? 0.18 : 2.8;
        } else {
          visual.railLightMatA.emissiveIntensity = 0.05;
          visual.railLightMatB.emissiveIntensity = 0.05;
        }
      }

      visual.tramMesh.visible = r.active;
      if (r.active) {
        const wrapped = Math.abs(r.trainX - r.prevTrainX) > 12;
        const tx = wrapped
          ? r.trainX
          : r.prevTrainX + (r.trainX - r.prevTrainX) * interpAlpha;
        visual.tramMesh.position.set(tx, -0.02, 0);
        visual.tramMesh.rotation.y = r.direction === 1 ? 0 : Math.PI;
      }
    }
  }

  public dispose(): void {
    for (const geo of Object.values(this.geos)) {
      geo.dispose();
    }
  }

  private createCollectibleMesh(item: CollectibleState): THREE.Object3D {
    const mesh =
      item.kind === 'corn'
        ? this.collectibleFactory.createCorn()
        : this.collectibleFactory.createPowerUp(item.kind);
    mesh.position.set(item.x, 0.58, 0);
    return mesh;
  }

  private buildPropMesh(prop: LaneProp): THREE.Group {
    const g = new THREE.Group();

    switch (prop.kind) {
      case 'tree': {
        const trunk = new THREE.Mesh(
          this.geos.trunk,
          this.mats.standard(0x8d5b3e, 0.9, 0.02),
        );
        trunk.position.y = 0.45;
        trunk.castShadow = true;
        const foliagePalette = [0x4caf50, 0x66bb6a, 0x43a047, 0x7cb342];
        const leafMat = this.mats.standard(
          foliagePalette[prop.colorIndex % foliagePalette.length],
          0.78,
          0.02,
        );
        const crown1 = new THREE.Mesh(this.geos.canopy, leafMat);
        crown1.position.set(0, 1.38, 0);
        crown1.scale.set(1.0, 0.92, 1.0);
        crown1.castShadow = true;
        const crown2 = new THREE.Mesh(this.geos.canopy, leafMat);
        crown2.position.set(0.28, 1.82, -0.14);
        crown2.scale.set(0.68, 0.65, 0.68);
        g.add(trunk, crown1, crown2);
        break;
      }

      case 'pine': {
        const trunk = new THREE.Mesh(
          this.geos.trunk,
          this.mats.standard(0x7c4d35, 0.9, 0.02),
        );
        trunk.position.y = 0.45;
        trunk.castShadow = true;
        const pineMat = this.mats.standard(0x2d6a4f, 0.82, 0.02);
        const c1 = new THREE.Mesh(this.geos.pineCone, pineMat);
        c1.position.y = 1.28;
        c1.castShadow = true;
        const c2 = new THREE.Mesh(this.geos.pineCone, pineMat);
        c2.position.y = 1.92;
        c2.scale.setScalar(0.72);
        g.add(trunk, c1, c2);
        break;
      }

      case 'bush': {
        const bushMat = this.mats.standard(0x52b788, 0.82, 0.02);
        const b1 = new THREE.Mesh(this.geos.bushBody, bushMat);
        b1.position.set(0, 0.3, 0);
        b1.scale.set(1.25, 0.82, 1.05);
        const flowerColors = [0xff595e, 0xffca3a, 0xff924c, 0xf8fafc];
        const dotMat = this.mats.standard(
          flowerColors[prop.colorIndex % flowerColors.length],
          0.4,
          0.05,
        );
        for (let i = 0; i < 3; i++) {
          const fl = new THREE.Mesh(this.geos.flowerDot, dotMat);
          fl.position.set((i - 1) * 0.24, 0.52 + (i === 1 ? 0.08 : 0), 0.22);
          g.add(fl);
        }
        g.add(b1);
        break;
      }

      case 'lamp': {
        const poleMat = this.mats.standard(0x334155, 0.45, 0.55);
        const pole = new THREE.Mesh(this.geos.lampPole, poleMat);
        pole.position.y = 1.38;
        pole.castShadow = true;
        const arm = new THREE.Mesh(this.geos.lampArm, poleMat);
        arm.position.set(0.28, 2.7, 0);
        const bulb = new THREE.Mesh(this.geos.lampBulb, this.mats.streetlampBulbMat);
        bulb.position.set(0.54, 2.58, 0);
        const pool = new THREE.Mesh(this.geos.lampPool, this.mats.streetlampPoolMat);
        pool.position.set(0.54, 0.015, 0);
        g.add(pole, arm, bulb, pool);
        break;
      }

      case 'bench': {
        const woodMat = this.mats.standard(0xb07d4f, 0.78, 0.04);
        const ironMat = this.mats.standard(0x2b3240, 0.5, 0.4);
        const seat = new THREE.Mesh(this.geos.benchSeat, woodMat);
        seat.position.y = 0.42;
        seat.castShadow = true;
        const back = new THREE.Mesh(this.geos.benchBack, woodMat);
        back.position.set(0, 0.72, -0.22);
        for (const lx of [-0.52, 0.52]) {
          const leg = new THREE.Mesh(this.geos.benchLeg, ironMat);
          leg.position.set(lx, 0.21, 0);
          g.add(leg);
        }
        g.add(seat, back);
        break;
      }

      case 'hydrant': {
        const redMat = this.mats.standard(0xe63946, 0.35, 0.15);
        const body = new THREE.Mesh(this.geos.hydrantBody, redMat);
        body.position.y = 0.31;
        const cap = new THREE.Mesh(this.geos.hydrantCap, redMat);
        cap.position.y = 0.64;
        const nozzle = new THREE.Mesh(this.geos.hydrantNozzle, this.mats.chromeMat);
        nozzle.rotation.z = Math.PI / 2;
        nozzle.position.y = 0.46;
        g.add(body, cap, nozzle);
        break;
      }

      case 'cone': {
        const orangeMat = this.mats.standard(0xff6b00, 0.42, 0.05);
        const base = new THREE.Mesh(this.geos.coneBase, orangeMat);
        base.position.y = 0.04;
        const cone = new THREE.Mesh(this.geos.coneBody, orangeMat);
        cone.position.y = 0.33;
        const stripe = new THREE.Mesh(
          this.geos.coneStripe,
          this.mats.standard(0xffffff, 0.4, 0.05, 0xffffff, 0.2),
        );
        stripe.position.y = 0.36;
        g.add(base, cone, stripe);
        break;
      }

      case 'barrier': {
        const concreteMat = this.mats.standard(0xcbd5e1, 0.85, 0.04);
        const wall = new THREE.Mesh(this.geos.barrierWall, concreteMat);
        wall.position.y = 0.36;
        wall.castShadow = true;
        const beacon = new THREE.Mesh(
          this.geos.barrierBeacon,
          this.mats.amberBeaconMat,
        );
        beacon.position.y = 0.84;
        g.add(wall, beacon);
        break;
      }

      case 'parkedCar': {
        // Grounded parked car with 4 real tires resting cleanly on sidewalk!
        const colors = [0x64748b, 0x457b9d, 0xd62828, 0x2a9d8f];
        const carMat = this.mats.standard(
          colors[prop.colorIndex % colors.length],
          0.42,
          0.14,
        );
        const base = new THREE.Mesh(this.geos.parkedBase, carMat);
        base.position.y = 0.36;
        base.castShadow = true;
        const cab = new THREE.Mesh(this.geos.parkedCab, carMat);
        cab.position.set(-0.08, 0.72, 0);
        const win = new THREE.Mesh(this.geos.parkedWin, this.mats.glassMat);
        win.position.set(-0.08, 0.72, 0);
        g.add(base, cab, win);
        for (const wx of [-0.46, 0.46]) {
          for (const wz of [-0.5, 0.5]) {
            const w = new THREE.Mesh(this.geos.parkedWheel, this.mats.tireMat);
            w.position.set(wx, 0.19, wz);
            g.add(w);
          }
        }
        break;
      }

      case 'awning': {
        const wallMat = this.mats.standard(0xe2e8f0, 0.72, 0.04);
        const awningColors = [0xe63946, 0x2a9d8f, 0xff9f1c, 0x3a86ff];
        const topMat = this.mats.standard(
          awningColors[prop.colorIndex % awningColors.length],
          0.55,
          0.04,
        );
        const facade = new THREE.Mesh(this.geos.awningFacade, wallMat);
        facade.position.y = 1.3;
        facade.castShadow = true;
        const win = new THREE.Mesh(this.geos.awningWin, this.mats.windowDuskMat);
        win.position.y = 1.1;
        const canopy = new THREE.Mesh(this.geos.awningCanopy, topMat);
        canopy.position.set(0, 1.85, 0.12);
        canopy.rotation.x = 0.18;
        g.add(facade, win, canopy);
        break;
      }

      case 'neonSign': {
        const frame = new THREE.Mesh(
          this.geos.neonFrame,
          this.mats.standard(0x273248, 0.65, 0.18),
        );
        frame.position.y = 1.5;
        frame.castShadow = true;
        const signMat =
          this.mats.neonSignMats[prop.colorIndex % this.mats.neonSignMats.length];
        const panel = new THREE.Mesh(this.geos.neonPanel, signMat);
        panel.position.y = 2.15;
        const strip = new THREE.Mesh(this.geos.neonStrip, signMat);
        strip.position.y = 1.18;
        g.add(frame, panel, strip);
        break;
      }

      case 'fence': {
        const woodMat = this.mats.standard(0xf8fafc, 0.75, 0.02);
        for (let i = -1; i <= 1; i++) {
          const picket = new THREE.Mesh(this.geos.fencePicket, woodMat);
          picket.position.set(i * 0.45, 0.42, 0);
          g.add(picket);
        }
        const rail = new THREE.Mesh(this.geos.fenceRail, woodMat);
        rail.position.y = 0.56;
        g.add(rail);
        break;
      }
    }

    return g;
  }

  private addOuterShadowBands(
    group: THREE.Group,
    y: number,
    color: number,
    opacity: number,
  ): void {
    const bandWidth = (PLAYABLE_MIN_COL - WORLD_MIN_COL + 1) * TILE_SIZE;
    const bandMat = this.mats.basic(color, opacity);
    bandMat.depthWrite = false;

    const leftBand = new THREE.Mesh(this.geos.outerBand, bandMat);
    leftBand.position.set(
      (PLAYABLE_MIN_COL - 0.5) * TILE_SIZE - bandWidth * 0.5,
      y,
      0,
    );
    const rightBand = new THREE.Mesh(this.geos.outerBand, bandMat);
    rightBand.position.set(
      (PLAYABLE_MAX_COL + 0.5) * TILE_SIZE + bandWidth * 0.5,
      y,
      0,
    );
    group.add(leftBand, rightBand);
  }

  private shadeHex(hex: number, delta: number): number {
    const c = new THREE.Color(hex);
    c.offsetHSL(0, 0, delta);
    return c.getHex();
  }
}
