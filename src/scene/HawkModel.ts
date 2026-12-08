import * as THREE from 'three';
import { MaterialLibrary } from './MaterialLibrary';

/**
 * Animated 3D swooping Hawk with ground shadow for anti-camp timeout sequence.
 * Reports exact `justGrabbed` edge at t = 0.45 so feathers & panic-flail sync cleanly.
 */
export class HawkModel {
  public readonly root = new THREE.Group();
  public readonly groundShadow: THREE.Mesh;

  private readonly hawkGroup = new THREE.Group();
  private readonly leftWing = new THREE.Group();
  private readonly rightWing = new THREE.Group();
  private readonly geos: THREE.BufferGeometry[] = [];
  private active = false;
  private progress = 0;
  private targetPos = new THREE.Vector3();
  private grabbed = false;

  constructor(mats: MaterialLibrary) {
    const bodyMat = mats.standard(0x5c3d2e, 0.72, 0.05);
    const chestMat = mats.standard(0xe9d8a6, 0.75, 0.04);
    const wingTipMat = mats.standard(0x3b261d, 0.76, 0.04);
    const beakMat = mats.standard(0xffb703, 0.4, 0.12);

    const track = <T extends THREE.BufferGeometry>(g: T): T => {
      this.geos.push(g);
      return g;
    };

    const torso = new THREE.Mesh(track(new THREE.SphereGeometry(0.45, 12, 10)), bodyMat);
    torso.scale.set(0.85, 0.78, 1.55);
    torso.castShadow = true;
    this.hawkGroup.add(torso);

    const head = new THREE.Mesh(track(new THREE.SphereGeometry(0.28, 10, 8)), chestMat);
    head.position.set(0, 0.14, 0.62);
    this.hawkGroup.add(head);

    const beak = new THREE.Mesh(track(new THREE.ConeGeometry(0.11, 0.34, 8)), beakMat);
    beak.rotation.x = Math.PI * 0.62;
    beak.position.set(0, 0.08, 0.92);
    this.hawkGroup.add(beak);

    const tail = new THREE.Mesh(track(new THREE.BoxGeometry(0.62, 0.08, 0.72)), wingTipMat);
    tail.position.set(0, 0.06, -0.82);
    this.hawkGroup.add(tail);

    const innerGeo = track(new THREE.BoxGeometry(1.15, 0.1, 0.72));
    const tipGeo = track(new THREE.BoxGeometry(0.95, 0.08, 0.54));
    const buildWing = (side: 1 | -1) => {
      const wg = new THREE.Group();
      const inner = new THREE.Mesh(innerGeo, bodyMat);
      inner.position.set(side * 0.6, 0, -0.05);
      inner.castShadow = true;
      const tip = new THREE.Mesh(tipGeo, wingTipMat);
      tip.position.set(side * 1.48, 0.02, -0.18);
      tip.rotation.y = side * 0.25;
      tip.castShadow = true;
      wg.add(inner, tip);
      return wg;
    };

    this.leftWing = buildWing(1);
    this.leftWing.position.set(0.32, 0.12, 0.08);
    this.rightWing = buildWing(-1);
    this.rightWing.position.set(-0.32, 0.12, 0.08);
    this.hawkGroup.add(this.leftWing, this.rightWing);

    const talonGeo = track(new THREE.ConeGeometry(0.08, 0.34, 6));
    for (const sx of [-0.18, 0.18]) {
      const talon = new THREE.Mesh(talonGeo, beakMat);
      talon.rotation.x = Math.PI;
      talon.position.set(sx, -0.36, 0.05);
      this.hawkGroup.add(talon);
    }

    this.hawkGroup.visible = false;
    this.root.add(this.hawkGroup);

    this.groundShadow = new THREE.Mesh(
      track(new THREE.PlaneGeometry(2.8, 2.8).rotateX(-Math.PI / 2)),
      mats.contactShadowMat,
    );
    this.groundShadow.position.y = 0.06;
    this.groundShadow.visible = false;
    this.root.add(this.groundShadow);
  }

  public startSwoop(targetX: number, targetZ: number): void {
    this.active = true;
    this.progress = 0;
    this.grabbed = false;
    this.targetPos.set(targetX, 0, targetZ);
    this.hawkGroup.visible = true;
    this.groundShadow.visible = true;
    this.groundShadow.position.set(targetX, 0.06, targetZ);
    this.groundShadow.scale.setScalar(0.2);
  }

  public hide(): void {
    this.active = false;
    this.grabbed = false;
    this.hawkGroup.visible = false;
    this.groundShadow.visible = false;
  }

  public update(dt: number): {
    done: boolean;
    carryingChicken: boolean;
    justGrabbed: boolean;
    position: THREE.Vector3;
  } {
    if (!this.active) {
      return {
        done: true,
        carryingChicken: false,
        justGrabbed: false,
        position: this.hawkGroup.position,
      };
    }

    this.progress += dt / 1.35;
    const t = Math.min(1, this.progress);

    const x = this.targetPos.x + (0.45 - t) * 26;
    const z = this.targetPos.z + (0.45 - t) * 18;
    const curve = Math.abs(t - 0.45) / 0.55;
    const y = 0.95 + curve * curve * 12.5;

    this.hawkGroup.position.set(x, y, z);
    this.hawkGroup.rotation.y = Math.atan2(-26, -18);
    this.hawkGroup.rotation.x = t < 0.45 ? 0.36 : -0.34;

    const flap = Math.sin(t * Math.PI * 10) * 0.72;
    this.leftWing.rotation.z = flap;
    this.rightWing.rotation.z = -flap;

    const shadowScale = Math.max(0.2, 1.45 - curve * 1.1);
    this.groundShadow.scale.setScalar(shadowScale);
    this.groundShadow.position.set(x, 0.06, z);

    let justGrabbed = false;
    if (!this.grabbed && t >= 0.45) {
      this.grabbed = true;
      justGrabbed = true;
    }

    return {
      done: this.progress >= 1.0,
      carryingChicken: this.grabbed,
      justGrabbed,
      position: this.hawkGroup.position,
    };
  }

  public dispose(): void {
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
  }
}
