import * as THREE from 'three';
import type { VehicleArchetype, VehicleState } from '../game/types';
import { MaterialLibrary } from './MaterialLibrary';

export interface VehicleView {
  group: THREE.Group;
  bodyPivot: THREE.Group;
  wheels: THREE.Object3D[];
  archetype: VehicleArchetype;
  taillightMeshes: THREE.Mesh[];
}

/**
 * Pooled stylized 3D vehicle builder with rotating wheels, glowing headlights,
 * additive ground light cones for dusk/twilight, alternating emergency strobes,
 * and a sleek 3-car articulated Light-Rail Tram.
 */
export class VehicleFactory {
  private readonly mats: MaterialLibrary;
  private readonly pools = new Map<string, VehicleView[]>();

  // Shared geometries reused across all pooled vehicles
  private readonly wheelGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.22, 12);
  private readonly hubGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.24, 10);
  private readonly headlightGeo = new THREE.BoxGeometry(0.1, 0.18, 0.22);
  private readonly beamGeo = new THREE.PlaneGeometry(3.2, 1.35);

  constructor(mats: MaterialLibrary) {
    this.mats = mats;
    this.wheelGeo.rotateX(Math.PI / 2);
    this.hubGeo.rotateX(Math.PI / 2);
    this.beamGeo.rotateX(-Math.PI / 2);
  }

  public acquire(state: VehicleState): VehicleView {
    const key = `${state.archetype}_${state.colorHex}`;
    const bucket = this.pools.get(key);
    let view = bucket?.pop();
    if (!view) {
      view = this.buildVehicle(state.archetype, state.colorHex);
    }
    view.group.visible = true;
    view.bodyPivot.rotation.set(0, 0, 0);
    view.bodyPivot.position.set(0, 0, 0);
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
    if (bucket.length < 18) {
      bucket.push(view);
    }
  }

  /**
   * Synchronizes position, direction, wheel rotation, bouncy suspension,
   * and dramatic nose-dive braking on crash!
   */
  public syncVehicleView(view: VehicleView, state: VehicleState, z: number): void {
    view.group.position.set(state.x, 0, z);
    view.group.rotation.y = state.direction === 1 ? 0 : Math.PI;

    // Suspension bounce & braking nose-dive
    const bounce = Math.sin(state.bobPhase) * 0.032;
    view.bodyPivot.position.y = bounce;

    if (state.brakingTimer > 0) {
      const dive = Math.sin(Math.min(1, state.brakingTimer / 0.6) * Math.PI) * 0.14;
      view.bodyPivot.rotation.z = -dive;
      for (const tail of view.taillightMeshes) {
        tail.material = this.mats.brakeLightMat;
      }
    } else {
      view.bodyPivot.rotation.z = Math.cos(state.bobPhase * 0.7) * 0.012;
      for (const tail of view.taillightMeshes) {
        tail.material = this.mats.taillightMat;
      }
    }

    for (const w of view.wheels) {
      w.rotation.z = -state.wheelAngle;
    }
  }

  /**
   * Builds a 3-car modern articulated city light-rail tram.
   */
  public buildTramMesh(): THREE.Group {
    const group = new THREE.Group();
    const carMat = this.mats.standard(0xf1f5f9, 0.35, 0.15);
    const stripeMat = this.mats.standard(0xe63946, 0.35, 0.1);
    const roofMat = this.mats.standard(0x94a3b8, 0.5, 0.2);
    const jointMat = this.mats.standard(0x334155, 0.75, 0.1);

    const carLen = 8.1;
    const offsets = [-8.6, 0, 8.6];

    for (let i = 0; i < offsets.length; i++) {
      const ox = offsets[i];
      const car = new THREE.Group();
      car.position.x = ox;

      const hull = new THREE.Mesh(new THREE.BoxGeometry(carLen, 1.85, 1.56), carMat);
      hull.position.y = 1.15;
      hull.castShadow = true;
      hull.receiveShadow = true;
      car.add(hull);

      const stripe = new THREE.Mesh(new THREE.BoxGeometry(carLen + 0.04, 0.34, 1.6), stripeMat);
      stripe.position.y = 0.68;
      car.add(stripe);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(carLen - 0.3, 0.18, 1.38), roofMat);
      roof.position.y = 2.15;
      car.add(roof);

      // Glowing side passenger windows
      for (let wx = -2.7; wx <= 2.7; wx += 1.8) {
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(1.3, 0.68, 1.62),
          this.mats.windowDuskMat,
        );
        win.position.set(wx, 1.42, 0);
        car.add(win);
      }

      // Sleek slanted nose + twin bright headlamps on front and rear cars
      if (i === 2 || i === 0) {
        const sign = i === 2 ? 1 : -1;
        const windshield = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.85, 1.3),
          this.mats.glassMat,
        );
        windshield.position.set(sign * (carLen * 0.5 + 0.02), 1.4, 0);
        car.add(windshield);

        for (const lz of [-0.42, 0.42]) {
          const lamp = new THREE.Mesh(
            new THREE.BoxGeometry(0.12, 0.22, 0.26),
            sign === 1 ? this.mats.headlightLensMat : this.mats.taillightMat,
          );
          lamp.position.set(sign * (carLen * 0.5 + 0.04), 0.72, lz);
          car.add(lamp);
        }
      }

      group.add(car);
    }

    // Articulated bellows connectors between cars
    for (const jx of [-4.3, 4.3]) {
      const joint = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 1.32), jointMat);
      joint.position.set(jx, 1.12, 0);
      group.add(joint);
    }

    // Forward additive headlamp cone
    const tramBeam = new THREE.Mesh(
      new THREE.PlaneGeometry(6.2, 2.2).rotateX(-Math.PI / 2),
      this.mats.headlightBeamMat,
    );
    tramBeam.position.set(15.8, 0.12, 0);
    group.add(tramBeam);

    return group;
  }

  private buildVehicle(archetype: VehicleArchetype, colorHex: number): VehicleView {
    const group = new THREE.Group();
    const bodyPivot = new THREE.Group();
    group.add(bodyPivot);

    const wheels: THREE.Object3D[] = [];
    const taillightMeshes: THREE.Mesh[] = [];

    const bodyMat = this.mats.standard(colorHex, 0.36, 0.14);
    const bumperMat = this.mats.standard(0x2b3240, 0.65, 0.15);

    const addWheels = (xPositions: number[], zHalf: number, radiusScale = 1) => {
      for (const wx of xPositions) {
        for (const side of [-1, 1]) {
          const wheelGroup = new THREE.Group();
          const tire = new THREE.Mesh(this.wheelGeo, this.mats.tireMat);
          const hub = new THREE.Mesh(this.hubGeo, this.mats.hubcapMat);
          wheelGroup.add(tire, hub);
          wheelGroup.scale.setScalar(radiusScale);
          wheelGroup.position.set(wx, 0.28 * radiusScale, side * zHalf);
          group.add(wheelGroup);
          wheels.push(wheelGroup);
        }
      }
    };

    const addLights = (frontX: number, rearX: number, y: number, zHalf: number) => {
      for (const side of [-1, 1]) {
        const hl = new THREE.Mesh(this.headlightGeo, this.mats.headlightLensMat);
        hl.position.set(frontX, y, side * zHalf);
        bodyPivot.add(hl);

        const tl = new THREE.Mesh(this.headlightGeo, this.mats.taillightMat);
        tl.position.set(rearX, y, side * zHalf);
        bodyPivot.add(tl);
        taillightMeshes.push(tl);
      }

      // Ground-grazing additive headlight beam cone (fades in automatically at dusk!)
      const beam = new THREE.Mesh(this.beamGeo, this.mats.headlightBeamMat);
      beam.position.set(frontX + 1.7, 0.08, 0);
      bodyPivot.add(beam);
    };

    if (archetype === 'hatchback' || archetype === 'taxi' || archetype === 'police') {
      const len = archetype === 'hatchback' ? 2.45 : 2.9;
      const w = 1.32;

      const chassis = new THREE.Mesh(new THREE.BoxGeometry(len, 0.56, w), bodyMat);
      chassis.position.y = 0.54;
      chassis.castShadow = true;
      chassis.receiveShadow = true;
      bodyPivot.add(chassis);

      // Bumpers
      const fBumper = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.22, w + 0.06), bumperMat);
      fBumper.position.set(len * 0.5 + 0.02, 0.36, 0);
      const rBumper = fBumper.clone();
      rBumper.position.x = -len * 0.5 - 0.02;
      bodyPivot.add(fBumper, rBumper);

      // Cabin
      const cabLen = len * 0.56;
      const cabMat =
        archetype === 'police' ? this.mats.standard(0xf8fafc, 0.35, 0.1) : bodyMat;
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(cabLen, 0.52, w - 0.14), cabMat);
      cabin.position.set(-0.14, 1.04, 0);
      cabin.castShadow = true;
      bodyPivot.add(cabin);

      // Windshield & side windows
      const frontWin = new THREE.Mesh(
        new THREE.BoxGeometry(cabLen + 0.05, 0.36, w - 0.26),
        this.mats.glassMat,
      );
      frontWin.position.set(-0.14, 1.04, 0);
      const sideWin = new THREE.Mesh(
        new THREE.BoxGeometry(cabLen - 0.22, 0.36, w - 0.1),
        this.mats.glassMat,
      );
      sideWin.position.set(-0.14, 1.04, 0);
      bodyPivot.add(frontWin, sideWin);

      if (archetype === 'taxi') {
        const checker = new THREE.Mesh(
          new THREE.BoxGeometry(len + 0.03, 0.16, w + 0.03),
          this.mats.taxiStripeMat,
        );
        checker.position.y = 0.56;
        const sign = new THREE.Mesh(
          new THREE.BoxGeometry(0.36, 0.2, 0.52),
          this.mats.taxiSignMat,
        );
        sign.position.set(-0.1, 1.39, 0);
        bodyPivot.add(checker, sign);
      }

      if (archetype === 'police') {
        // White side door panel + flashing red/blue lightbar
        const door = new THREE.Mesh(
          new THREE.BoxGeometry(1.2, 0.48, w + 0.04),
          this.mats.standard(0xf8fafc, 0.35, 0.08),
        );
        door.position.set(-0.1, 0.55, 0);
        const redLight = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.16, 0.42),
          this.mats.policeRedMat,
        );
        redLight.position.set(-0.1, 1.38, -0.22);
        const blueLight = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.16, 0.42),
          this.mats.policeBlueMat,
        );
        blueLight.position.set(-0.1, 1.38, 0.22);
        bodyPivot.add(door, redLight, blueLight);
      }

      addWheels([-len * 0.31, len * 0.31], w * 0.5, 1.0);
      addLights(len * 0.5 + 0.02, -len * 0.5 - 0.02, 0.56, w * 0.35);
    } else if (archetype === 'sports') {
      const len = 3.05;
      const w = 1.4;
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(len, 0.46, w), bodyMat);
      chassis.position.y = 0.44;
      chassis.castShadow = true;
      bodyPivot.add(chassis);

      // Racing stripe
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.02, 0.48, 0.26),
        this.mats.standard(0xf8fafc, 0.3, 0.1),
      );
      stripe.position.y = 0.45;
      bodyPivot.add(stripe);

      const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.38, w - 0.2), this.mats.glassMat);
      cabin.position.set(-0.2, 0.82, 0);
      cabin.castShadow = true;
      bodyPivot.add(cabin);

      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.08, w - 0.22), bodyMat);
      roof.position.set(-0.26, 1.02, 0);
      bodyPivot.add(roof);

      // Rear Wing Spoiler
      const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, w + 0.06), bumperMat);
      wingBlade.position.set(-len * 0.44, 0.94, 0);
      for (const sz of [-0.42, 0.42]) {
        const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.28, 0.07), bumperMat);
        strut.position.set(-len * 0.44, 0.78, sz);
        bodyPivot.add(strut);
      }
      bodyPivot.add(wingBlade);

      addWheels([-0.96, 0.96], w * 0.5, 0.96);
      addLights(len * 0.5 + 0.02, -len * 0.5 - 0.02, 0.46, w * 0.36);
    } else if (archetype === 'van' || archetype === 'ambulance') {
      const len = archetype === 'ambulance' ? 3.65 : 3.45;
      const w = 1.44;
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1.15, w), bodyMat);
      body.position.y = 0.88;
      body.castShadow = true;
      body.receiveShadow = true;
      bodyPivot.add(body);

      const frontWin = new THREE.Mesh(
        new THREE.BoxGeometry(0.45, 0.46, w - 0.16),
        this.mats.glassMat,
      );
      frontWin.position.set(len * 0.38, 1.14, 0);
      bodyPivot.add(frontWin);

      if (archetype === 'ambulance') {
        const stripe = new THREE.Mesh(
          new THREE.BoxGeometry(len + 0.04, 0.22, w + 0.04),
          this.mats.standard(0xe63946, 0.35, 0.08),
        );
        stripe.position.y = 0.74;
        // Medical cross on sides
        const crossH = new THREE.Mesh(
          new THREE.BoxGeometry(0.54, 0.18, w + 0.06),
          this.mats.standard(0xe63946, 0.35, 0.08),
        );
        crossH.position.set(-0.45, 1.12, 0);
        const crossV = new THREE.Mesh(
          new THREE.BoxGeometry(0.18, 0.54, w + 0.06),
          this.mats.standard(0xe63946, 0.35, 0.08),
        );
        crossV.position.set(-0.45, 1.12, 0);

        const beaconL = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.18, 0.38),
          this.mats.policeRedMat,
        );
        beaconL.position.set(len * 0.28, 1.54, -0.32);
        const beaconR = new THREE.Mesh(
          new THREE.BoxGeometry(0.28, 0.18, 0.38),
          this.mats.headlightLensMat,
        );
        beaconR.position.set(len * 0.28, 1.54, 0.32);
        bodyPivot.add(stripe, crossH, crossV, beaconL, beaconR);
      } else {
        // Roof parcel rack on courier van
        const box1 = new THREE.Mesh(
          new THREE.BoxGeometry(0.85, 0.34, 0.85),
          this.mats.standard(0xd4a373, 0.8, 0.02),
        );
        box1.position.set(-0.45, 1.62, 0.12);
        box1.castShadow = true;
        bodyPivot.add(box1);
      }

      addWheels([-len * 0.32, len * 0.32], w * 0.5, 1.08);
      addLights(len * 0.5 + 0.02, -len * 0.5 - 0.02, 0.58, w * 0.36);
    } else if (archetype === 'bus') {
      const len = 6.0;
      const w = 1.52;
      const body = new THREE.Mesh(new THREE.BoxGeometry(len, 1.55, w), bodyMat);
      body.position.y = 1.08;
      body.castShadow = true;
      body.receiveShadow = true;
      bodyPivot.add(body);

      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(len + 0.04, 0.24, w + 0.04),
        this.mats.standard(0xf8fafc, 0.45, 0.06),
      );
      stripe.position.y = 0.68;
      bodyPivot.add(stripe);

      // Glowing passenger windows at twilight
      for (let wx = -2.1; wx <= 2.1; wx += 1.05) {
        const win = new THREE.Mesh(
          new THREE.BoxGeometry(0.82, 0.56, w + 0.05),
          this.mats.windowDuskMat,
        );
        win.position.set(wx, 1.32, 0);
        bodyPivot.add(win);
      }
      const frontWin = new THREE.Mesh(
        new THREE.BoxGeometry(0.12, 0.68, w - 0.18),
        this.mats.glassMat,
      );
      frontWin.position.set(len * 0.5 + 0.01, 1.28, 0);
      bodyPivot.add(frontWin);

      // Roof AC pods
      for (const ax of [-1.2, 1.1]) {
        const ac = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.18, 0.92),
          this.mats.standard(0xe2e8f0, 0.5, 0.1),
        );
        ac.position.set(ax, 1.94, 0);
        bodyPivot.add(ac);
      }

      addWheels([-2.0, 2.0], w * 0.5, 1.16);
      addLights(len * 0.5 + 0.02, -len * 0.5 - 0.02, 0.58, w * 0.38);
    } else if (archetype === 'semi') {
      const w = 1.56;
      // Front tractor cab
      const cab = new THREE.Mesh(
        new THREE.BoxGeometry(1.85, 1.52, w - 0.08),
        this.mats.standard(0xf8fafc, 0.38, 0.15),
      );
      cab.position.set(2.55, 1.08, 0);
      cab.castShadow = true;
      bodyPivot.add(cab);

      const nose = new THREE.Mesh(
        new THREE.BoxGeometry(0.75, 0.84, w - 0.16),
        this.mats.standard(0xf8fafc, 0.38, 0.15),
      );
      nose.position.set(3.45, 0.74, 0);
      nose.castShadow = true;
      bodyPivot.add(nose);

      const cabWin = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.54, w - 0.24),
        this.mats.glassMat,
      );
      cabWin.position.set(3.42, 1.38, 0);
      bodyPivot.add(cabWin);

      // Chrome exhaust stacks
      for (const sz of [-0.62, 0.62]) {
        const stack = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 1.45, 8),
          this.mats.chromeMat,
        );
        stack.position.set(1.62, 1.42, sz);
        bodyPivot.add(stack);
      }

      // Cargo trailer
      const trailer = new THREE.Mesh(new THREE.BoxGeometry(5.1, 1.88, w), bodyMat);
      trailer.position.set(-1.12, 1.34, 0);
      trailer.castShadow = true;
      trailer.receiveShadow = true;
      bodyPivot.add(trailer);

      addWheels([-2.9, -1.9, 1.6, 3.1], w * 0.5, 1.18);
      addLights(3.84, -3.68, 0.58, w * 0.38);
    }

    return {
      group,
      bodyPivot,
      wheels,
      archetype,
      taillightMeshes,
    };
  }
}
