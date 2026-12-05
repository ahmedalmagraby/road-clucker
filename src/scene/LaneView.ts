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

export interface ActiveLaneVisual {
  data: LaneData;
  group: THREE.Group;
  vehicleViews: Map<number, VehicleView>;
  collectibleMeshes: Map<number, THREE.Object3D>;
  tramMesh: THREE.Group | null;
  boomGates: THREE.Object3D[];
  railRedLights: THREE.Mesh[];
  railLightMatA: THREE.MeshStandardMaterial | null;
  railLightMatB: THREE.MeshStandardMaterial | null;
}

/**
 * Builds rich toy-diorama lane geometry (suburban grass, downtown sidewalks,
 * multi-lane roads with crosswalks, and animated city rail crossings) and
 * manages pooled vehicles & collectibles per row.
 */
export class LaneViewBuilder {
  private readonly mats: MaterialLibrary;
  private readonly vehicleFactory: VehicleFactory;
  private readonly collectibleFactory: CollectibleFactory;

  // Shared strip & prop geometries
  private readonly groundStripGeo = new THREE.BoxGeometry(ROW_SPAN, 0.34, TILE_SIZE);
  private readonly roadStripGeo = new THREE.BoxGeometry(ROW_SPAN, 0.24, TILE_SIZE);
  private readonly curbStripGeo = new THREE.BoxGeometry(ROW_SPAN, 0.08, 0.14);
  private readonly trunkGeo = new THREE.CylinderGeometry(0.14, 0.2, 0.9, 7);
  private readonly canopyGeo = new THREE.SphereGeometry(0.68, 10, 8);
  private readonly pineConeGeo = new THREE.ConeGeometry(0.65, 1.35, 8);
  private readonly coneGeo = new THREE.ConeGeometry(0.24, 0.58, 8);
  private readonly lampPoleGeo = new THREE.CylinderGeometry(0.06, 0.09, 2.75, 8);
  private readonly lampPoolGeo = new THREE.CircleGeometry(1.75, 16).rotateX(-Math.PI / 2);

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
    const railRedLights: THREE.Mesh[] = [];
    let railLightMatA: THREE.MeshStandardMaterial | null = null;
    let railLightMatB: THREE.MeshStandardMaterial | null = null;
    let tramMesh: THREE.Group | null = null;

    if (lane.type === 'median') {
      const grassColor =
        lane.row % 2 === 0 ? palette.medianHex : this.shadeHex(palette.medianHex, -0.05);
      const strip = new THREE.Mesh(
        this.groundStripGeo,
        this.mats.standard(grassColor, 0.88, 0.02),
      );
      strip.position.y = -0.14;
      strip.receiveShadow = true;
      group.add(strip);

      // Subtle grass edge trim on outer flanks
      this.addOuterShadowBands(group, 0.04, 0x0f172a, 0.12);
    } else if (lane.type === 'sidewalk') {
      const strip = new THREE.Mesh(this.groundStripGeo, this.mats.sidewalkTileMat);
      strip.position.y = -0.14;
      strip.receiveShadow = true;
      group.add(strip);

      // Crisp raised curb lip front and back
      const curbMat = this.mats.standard(0xb8c4d2, 0.78, 0.04);
      const curbF = new THREE.Mesh(this.curbStripGeo, curbMat);
      curbF.position.set(0, 0.02, -TILE_SIZE * 0.48);
      const curbB = curbF.clone();
      curbB.position.z = TILE_SIZE * 0.48;
      group.add(curbF, curbB);

      this.addOuterShadowBands(group, 0.05, 0x0f172a, 0.14);
    } else if (lane.type === 'road') {
      const roadColor =
        lane.roadGroupIndex % 2 === 0
          ? palette.roadHex
          : this.shadeHex(palette.roadHex, 0.05);
      const strip = new THREE.Mesh(
        this.roadStripGeo,
        this.mats.standard(roadColor, 0.86, 0.04),
      );
      strip.position.y = -0.18;
      strip.receiveShadow = true;
      group.add(strip);

      // Lane divider stripes between multi-lane roads
      if (lane.roadGroupIndex > 0) {
        const isCenterYellow =
          lane.isHighway &&
          lane.roadGroupIndex === Math.ceil(lane.roadGroupSize / 2);

        if (isCenterYellow) {
          for (const offset of [-0.09, 0.09]) {
            const line = new THREE.Mesh(
              new THREE.BoxGeometry(ROW_SPAN, 0.02, 0.08),
              this.mats.highwayYellowMat,
            );
            line.position.set(0, -0.055, TILE_SIZE * 0.5 + offset);
            group.add(line);
          }
        } else {
          const dashGeo = new THREE.BoxGeometry(1.15, 0.02, 0.1);
          for (let x = -22; x <= 22; x += 3.2) {
            const dash = new THREE.Mesh(dashGeo, this.mats.roadDashMat);
            dash.position.set(x, -0.055, TILE_SIZE * 0.5);
            group.add(dash);
          }
        }
      }

      // Crisp pedestrian crosswalk zebra stripes
      if (lane.isCrosswalk) {
        const zebraGeo = new THREE.BoxGeometry(0.55, 0.022, TILE_SIZE * 0.72);
        for (let col = -3; col <= 3; col++) {
          const bar = new THREE.Mesh(zebraGeo, this.mats.crosswalkStripeMat);
          bar.position.set(col * TILE_SIZE, -0.05, 0);
          group.add(bar);
        }
      }
    } else if (lane.type === 'rail') {
      // Crushed gravel track bed
      const bed = new THREE.Mesh(
        this.roadStripGeo,
        this.mats.standard(0x52525b, 0.94, 0.02),
      );
      bed.position.y = -0.17;
      bed.receiveShadow = true;
      group.add(bed);

      // Wooden sleepers
      const tieGeo = new THREE.BoxGeometry(0.28, 0.08, 1.5);
      const tieMat = this.mats.standard(0x6b4c3b, 0.9, 0.02);
      for (let x = -26; x <= 26; x += 1.05) {
        const tie = new THREE.Mesh(tieGeo, tieMat);
        tie.position.set(x, -0.02, 0);
        tie.receiveShadow = true;
        group.add(tie);
      }

      // Twin gleaming steel rails
      const railGeo = new THREE.BoxGeometry(ROW_SPAN, 0.09, 0.11);
      for (const rz of [-0.46, 0.46]) {
        const rail = new THREE.Mesh(railGeo, this.mats.chromeMat);
        rail.position.set(0, 0.04, rz);
        group.add(rail);
      }

      // Animated Red/White Boom Gates & Alternating Crossbuck Lights on both edges
      railLightMatA = new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      });
      railLightMatB = new THREE.MeshStandardMaterial({
        color: 0xff2a2a,
        emissive: 0xff1e1e,
        emissiveIntensity: 0.15,
        roughness: 0.25,
      });

      const gateCols = [PLAYABLE_MIN_COL - 0.65, PLAYABLE_MAX_COL + 0.65];
      for (let i = 0; i < gateCols.length; i++) {
        const gx = gateCols[i] * TILE_SIZE;
        const postGroup = new THREE.Group();
        postGroup.position.set(gx, 0, 0.85);

        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.1, 2.25, 8),
          this.mats.standard(0x64748b, 0.5, 0.4),
        );
        pole.position.y = 1.12;
        pole.castShadow = true;
        postGroup.add(pole);

        // Dual alternating red signal lamps
        const housing = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 0.28, 0.22),
          this.mats.standard(0x1e2430, 0.55, 0.2),
        );
        housing.position.set(0, 2.02, 0);
        postGroup.add(housing);

        const lampA = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          railLightMatA,
        );
        lampA.position.set(-0.2, 2.02, 0.12);
        const lampB = new THREE.Mesh(
          new THREE.SphereGeometry(0.11, 8, 8),
          railLightMatB,
        );
        lampB.position.set(0.2, 2.02, 0.12);
        postGroup.add(lampA, lampB);
        railRedLights.push(lampA, lampB);

        // Hinged Boom Gate Arm
        const gatePivot = new THREE.Group();
        gatePivot.position.set(0, 0.92, 0.1);
        const armDir = i === 0 ? 1 : -1;
        const arm = new THREE.Mesh(
          new THREE.BoxGeometry(3.4, 0.12, 0.12),
          this.mats.boomStripeMat,
        );
        arm.position.x = armDir * 1.65;
        arm.castShadow = true;
        gatePivot.add(arm);
        // Raised upward by default
        gatePivot.rotation.z = armDir * 1.35;
        postGroup.add(gatePivot);
        boomGates.push(gatePivot);

        group.add(postGroup);
      }

      // Attach Light-Rail Tram
      tramMesh = this.vehicleFactory.buildTramMesh();
      tramMesh.visible = false;
      group.add(tramMesh);
    }

    // Build props on this row
    for (const prop of lane.props) {
      const propObj = this.buildPropMesh(prop);
      propObj.position.set(prop.col * TILE_SIZE, 0, 0);
      group.add(propObj);
    }

    // Attach initial pooled vehicles
    const vehicleViews = new Map<number, VehicleView>();
    for (const v of lane.vehicles) {
      const view = this.vehicleFactory.acquire(v);
      this.vehicleFactory.syncVehicleView(view, v, 0);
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
      railRedLights,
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
  ): void {
    const { data } = visual;

    // Sync moving road vehicles
    for (const v of data.vehicles) {
      const view = visual.vehicleViews.get(v.id);
      if (view) {
        this.vehicleFactory.syncVehicleView(view, v, 0);
      }
    }

    // Animate collectibles (buoyant bob + spin + magnet tracking)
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

    // Animate City Rail Crossing (lowering boom gates, alternating flashers, express tram)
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
          visual.railLightMatA.emissiveIntensity = pulse ? 2.8 : 0.15;
          visual.railLightMatB.emissiveIntensity = pulse ? 0.15 : 2.8;
        } else {
          visual.railLightMatA.emissiveIntensity = 0.08;
          visual.railLightMatB.emissiveIntensity = 0.08;
        }
      }

      visual.tramMesh.visible = r.active;
      if (r.active) {
        visual.tramMesh.position.set(r.trainX, 0, 0);
        visual.tramMesh.rotation.y = r.direction === 1 ? 0 : Math.PI;
      }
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
          this.trunkGeo,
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
        const crown1 = new THREE.Mesh(this.canopyGeo, leafMat);
        crown1.position.set(0, 1.38, 0);
        crown1.scale.set(1.0, 0.92, 1.0);
        crown1.castShadow = true;
        const crown2 = new THREE.Mesh(this.canopyGeo, leafMat);
        crown2.position.set(0.28, 1.82, -0.14);
        crown2.scale.set(0.68, 0.65, 0.68);
        crown2.castShadow = true;
        g.add(trunk, crown1, crown2);
        break;
      }

      case 'pine': {
        const trunk = new THREE.Mesh(
          this.trunkGeo,
          this.mats.standard(0x7c4d35, 0.9, 0.02),
        );
        trunk.position.y = 0.45;
        trunk.castShadow = true;
        const pineMat = this.mats.standard(0x2d6a4f, 0.82, 0.02);
        const c1 = new THREE.Mesh(this.pineConeGeo, pineMat);
        c1.position.y = 1.28;
        c1.castShadow = true;
        const c2 = new THREE.Mesh(this.pineConeGeo, pineMat);
        c2.position.y = 1.92;
        c2.scale.setScalar(0.72);
        c2.castShadow = true;
        g.add(trunk, c1, c2);
        break;
      }

      case 'bush': {
        const bushMat = this.mats.standard(0x52b788, 0.82, 0.02);
        const b1 = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), bushMat);
        b1.position.set(0, 0.34, 0);
        b1.scale.set(1.25, 0.82, 1.05);
        b1.castShadow = true;
        const flowerColors = [0xff595e, 0xffca3a, 0xff924c, 0xf8fafc];
        const dotMat = this.mats.standard(
          flowerColors[prop.colorIndex % flowerColors.length],
          0.4,
          0.05,
        );
        for (let i = 0; i < 3; i++) {
          const fl = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), dotMat);
          fl.position.set((i - 1) * 0.24, 0.56 + (i === 1 ? 0.08 : 0), 0.22);
          g.add(fl);
        }
        g.add(b1);
        break;
      }

      case 'lamp': {
        const poleMat = this.mats.standard(0x334155, 0.45, 0.55);
        const pole = new THREE.Mesh(this.lampPoleGeo, poleMat);
        pole.position.y = 1.38;
        pole.castShadow = true;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.09, 0.09), poleMat);
        arm.position.set(0.28, 2.7, 0);
        const bulb = new THREE.Mesh(
          new THREE.SphereGeometry(0.2, 10, 8),
          this.mats.streetlampBulbMat,
        );
        bulb.position.set(0.54, 2.58, 0);
        const pool = new THREE.Mesh(this.lampPoolGeo, this.mats.streetlampPoolMat);
        pool.position.set(0.54, 0.06, 0);
        g.add(pole, arm, bulb, pool);
        break;
      }

      case 'bench': {
        const woodMat = this.mats.standard(0xb07d4f, 0.78, 0.04);
        const ironMat = this.mats.standard(0x2b3240, 0.5, 0.4);
        const seat = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.12, 0.55), woodMat);
        seat.position.y = 0.44;
        seat.castShadow = true;
        const back = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.44, 0.1), woodMat);
        back.position.set(0, 0.74, -0.22);
        back.castShadow = true;
        for (const lx of [-0.52, 0.52]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.44, 0.5), ironMat);
          leg.position.set(lx, 0.22, 0);
          g.add(leg);
        }
        g.add(seat, back);
        break;
      }

      case 'hydrant': {
        const redMat = this.mats.standard(0xe63946, 0.35, 0.15);
        const body = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17, 0.21, 0.62, 10),
          redMat,
        );
        body.position.y = 0.31;
        body.castShadow = true;
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), redMat);
        cap.position.y = 0.64;
        const nozzle = new THREE.Mesh(
          new THREE.CylinderGeometry(0.07, 0.07, 0.48, 8),
          this.mats.chromeMat,
        );
        nozzle.rotation.z = Math.PI / 2;
        nozzle.position.y = 0.46;
        g.add(body, cap, nozzle);
        break;
      }

      case 'cone': {
        const orangeMat = this.mats.standard(0xff6b00, 0.42, 0.05);
        const base = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.62), orangeMat);
        base.position.y = 0.04;
        const cone = new THREE.Mesh(this.coneGeo, orangeMat);
        cone.position.y = 0.33;
        cone.castShadow = true;
        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.11, 0.16, 0.14, 8),
          this.mats.standard(0xffffff, 0.4, 0.05, 0xffffff, 0.2),
        );
        stripe.position.y = 0.36;
        g.add(base, cone, stripe);
        break;
      }

      case 'barrier': {
        const concreteMat = this.mats.standard(0xcbd5e1, 0.85, 0.04);
        const wall = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.72, 0.56), concreteMat);
        wall.position.y = 0.36;
        wall.castShadow = true;
        const beacon = new THREE.Mesh(
          new THREE.SphereGeometry(0.13, 8, 8),
          this.mats.amberBeaconMat,
        );
        beacon.position.y = 0.84;
        g.add(wall, beacon);
        break;
      }

      case 'parkedCar': {
        const colors = [0x64748b, 0x457b9d, 0xd62828, 0x2a9d8f];
        const carMat = this.mats.standard(colors[prop.colorIndex % colors.length], 0.42, 0.14);
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.46, 1.05), carMat);
        base.position.y = 0.38;
        base.castShadow = true;
        const cab = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.38, 0.92), carMat);
        cab.position.set(-0.08, 0.76, 0);
        cab.castShadow = true;
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(0.98, 0.25, 0.84),
          this.mats.glassMat,
        );
        win.position.set(-0.08, 0.76, 0);
        g.add(base, cab, win);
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
        const facade = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.5, 1.65), wallMat);
        facade.position.y = 1.25;
        facade.castShadow = true;
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.95, 1.7),
          this.mats.windowDuskMat,
        );
        win.position.y = 1.1;
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.82, 0.25, 1.95), topMat);
        canopy.position.set(0, 1.85, 0.12);
        canopy.rotation.x = 0.18;
        g.add(facade, win, canopy);
        break;
      }

      case 'neonSign': {
        const frame = new THREE.Mesh(
          new THREE.BoxGeometry(1.5, 2.8, 1.4),
          this.mats.standard(0x273248, 0.65, 0.18),
        );
        frame.position.y = 1.4;
        frame.castShadow = true;
        const signMat =
          this.mats.neonSignMats[prop.colorIndex % this.mats.neonSignMats.length];
        const panel = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.75, 1.46), signMat);
        panel.position.y = 2.05;
        const strip = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.14, 1.46), signMat);
        strip.position.y = 1.15;
        g.add(frame, panel, strip);
        break;
      }

      case 'fence': {
        const woodMat = this.mats.standard(0xf8fafc, 0.75, 0.02);
        for (let i = -1; i <= 1; i++) {
          const picket = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.85, 0.1), woodMat);
          picket.position.set(i * 0.45, 0.42, 0);
          picket.castShadow = true;
          g.add(picket);
        }
        const rail = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.12, 0.08), woodMat);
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
    const bandGeo = new THREE.PlaneGeometry(bandWidth, TILE_SIZE).rotateX(-Math.PI / 2);
    const bandMat = this.mats.basic(color, opacity);
    bandMat.depthWrite = false;

    const leftBand = new THREE.Mesh(bandGeo, bandMat);
    leftBand.position.set(
      (PLAYABLE_MIN_COL - 0.5) * TILE_SIZE - bandWidth * 0.5,
      y,
      0,
    );
    const rightBand = new THREE.Mesh(bandGeo, bandMat);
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
