import * as THREE from 'three';
import type { ActivePowerUps, CrashKind, SkinDefinition } from '../game/types';
import { MaterialLibrary } from './MaterialLibrary';

/**
 * Highly expressive, articulated procedural 3D Chicken rig supporting
 * 7 custom skins, hold-to-crouch squish, flapping hop arcs, curious
 * traffic-glancing idle, power-up auras, and comedy crash states.
 */
export class ChickenModel {
  public readonly root = new THREE.Group();

  private readonly mats: MaterialLibrary;
  private readonly squashGroup = new THREE.Group();
  private readonly bodyGroup = new THREE.Group();
  private readonly headGroup = new THREE.Group();
  private readonly combGroup = new THREE.Group();
  private readonly wattleGroup = new THREE.Group();
  private readonly lowerBeak = new THREE.Group();
  private readonly tailGroup = new THREE.Group();
  private readonly leftWing = new THREE.Group();
  private readonly rightWing = new THREE.Group();
  private readonly leftLeg = new THREE.Group();
  private readonly rightLeg = new THREE.Group();
  private readonly leftEye = new THREE.Group();
  private readonly rightEye = new THREE.Group();
  private readonly accessoryGroup = new THREE.Group();
  private readonly dizzyGroup = new THREE.Group();

  // Power-up visual indicators
  private readonly shieldBubble: THREE.Mesh;
  private readonly magnetRing: THREE.Mesh;

  // Dynamic animation state
  private elapsed = 0;
  private blinkTimer = 2.4;
  private peckTimer = 3.2;
  private peckProgress = 0;
  private cluckOpenTimer = 0;
  private landSquash = 0;
  private combJiggle = 0;
  private combVel = 0;
  private facingYaw = Math.PI; // -Z forward
  private targetYaw = Math.PI;
  private lookTargetYaw = 0;

  // Crash animation state
  private crashKind: CrashKind | null = null;
  private crashTimer = 0;
  private tumbleVel = new THREE.Vector3();
  private tumbleSpin = new THREE.Vector3();
  private ninjaRibbons: THREE.Mesh[] = [];

  constructor(mats: MaterialLibrary, initialSkin: SkinDefinition) {
    this.mats = mats;

    this.root.add(this.squashGroup);
    this.squashGroup.add(this.bodyGroup);

    // Power-up Shield Bubble
    const shieldGeo = new THREE.SphereGeometry(0.95, 20, 14);
    const shieldMat = new THREE.MeshStandardMaterial({
      color: 0xffd166,
      emissive: 0xffb703,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.28,
      roughness: 0.15,
      depthWrite: false,
    });
    this.shieldBubble = new THREE.Mesh(shieldGeo, shieldMat);
    this.shieldBubble.position.y = 0.78;
    this.shieldBubble.visible = false;
    this.root.add(this.shieldBubble);

    // Power-up Magnet Ring
    const magGeo = new THREE.TorusGeometry(0.86, 0.055, 8, 28);
    const magMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.72,
    });
    this.magnetRing = new THREE.Mesh(magGeo, magMat);
    this.magnetRing.rotation.x = Math.PI / 2;
    this.magnetRing.position.y = 0.18;
    this.magnetRing.visible = false;
    this.root.add(this.magnetRing);

    // Dizzy orbiting stars for pancake crash
    const starGeo = new THREE.OctahedronGeometry(0.14, 0);
    const starMat = mats.standard(0xffd166, 0.25, 0.2, 0xffbe0b, 0.8);
    for (let i = 0; i < 3; i++) {
      const star = new THREE.Mesh(starGeo, starMat);
      const a = (i / 3) * Math.PI * 2;
      star.position.set(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55);
      this.dizzyGroup.add(star);
    }
    this.dizzyGroup.position.y = 0.85;
    this.dizzyGroup.visible = false;
    this.root.add(this.dizzyGroup);

    this.applySkin(initialSkin);
  }

  public applySkin(skin: SkinDefinition): void {
    this.clearGroup(this.bodyGroup);
    this.clearGroup(this.headGroup);
    this.clearGroup(this.combGroup);
    this.clearGroup(this.wattleGroup);
    this.clearGroup(this.lowerBeak);
    this.clearGroup(this.tailGroup);
    this.clearGroup(this.leftWing);
    this.clearGroup(this.rightWing);
    this.clearGroup(this.leftLeg);
    this.clearGroup(this.rightLeg);
    this.clearGroup(this.leftEye);
    this.clearGroup(this.rightEye);
    this.clearGroup(this.accessoryGroup);
    this.ninjaRibbons = [];

    const isMetallic = skin.id === 'royal' || skin.id === 'cyber';
    const bodyMat = this.mats.standard(
      skin.bodyColor,
      isMetallic ? 0.34 : 0.58,
      isMetallic ? 0.45 : 0.04,
    );
    const wingMat = this.mats.standard(
      skin.wingColor,
      isMetallic ? 0.36 : 0.62,
      isMetallic ? 0.4 : 0.04,
    );
    const bellyMat = this.mats.standard(skin.bellyColor, 0.65, 0.03);
    const combMat = this.mats.standard(skin.combColor, 0.45, 0.05);
    const beakMat = this.mats.standard(skin.beakColor, 0.42, 0.08);
    const legMat = this.mats.standard(skin.legColor, 0.5, 0.05);
    const eyeMat = this.mats.standard(0x161a22, 0.12, 0.1);
    const glintMat = this.mats.basic(0xffffff);

    // 1. Plump sculpted body (positioned above legs)
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.46, 16, 14), bodyMat);
    torso.scale.set(0.95, 0.9, 1.15);
    torso.position.set(0, 0.58, 0);
    torso.castShadow = true;
    torso.receiveShadow = true;
    this.bodyGroup.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 12), bellyMat);
    chest.position.set(0, 0.54, 0.24);
    chest.scale.set(0.92, 0.88, 0.72);
    this.bodyGroup.add(chest);

    // 2. Articulated Head Group (+Z is chicken forward in local space)
    this.headGroup.position.set(0, 0.95, 0.22);
    this.bodyGroup.add(this.headGroup);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 14), bodyMat);
    head.scale.set(0.96, 1.02, 0.98);
    head.castShadow = true;
    this.headGroup.add(head);

    // Eyes with bright catchlights
    const eyeBallGeo = new THREE.SphereGeometry(0.068, 10, 8);
    const glintGeo = new THREE.SphereGeometry(0.024, 8, 6);

    const lEyeMesh = new THREE.Mesh(eyeBallGeo, eyeMat);
    const lGlint = new THREE.Mesh(glintGeo, glintMat);
    lGlint.position.set(0.02, 0.025, 0.055);
    this.leftEye.add(lEyeMesh, lGlint);
    this.leftEye.position.set(0.22, 0.07, 0.19);
    this.headGroup.add(this.leftEye);

    const rEyeMesh = new THREE.Mesh(eyeBallGeo, eyeMat);
    const rGlint = new THREE.Mesh(glintGeo, glintMat);
    rGlint.position.set(-0.02, 0.025, 0.055);
    this.rightEye.add(rEyeMesh, rGlint);
    this.rightEye.position.set(-0.22, 0.07, 0.19);
    this.headGroup.add(this.rightEye);

    // Articulated Beak (upper + lower jaw)
    const upperBeak = new THREE.Mesh(
      new THREE.ConeGeometry(0.115, 0.28, 10),
      beakMat,
    );
    upperBeak.rotation.x = Math.PI / 2;
    upperBeak.scale.set(1.15, 1.0, 0.72);
    upperBeak.position.set(0, -0.01, 0.36);
    upperBeak.castShadow = true;
    this.headGroup.add(upperBeak);

    this.lowerBeak.position.set(0, -0.06, 0.24);
    const lowerMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.085, 0.21, 8),
      beakMat,
    );
    lowerMesh.rotation.x = Math.PI / 2;
    lowerMesh.scale.set(1.0, 1.0, 0.6);
    lowerMesh.position.set(0, 0, 0.09);
    this.lowerBeak.add(lowerMesh);
    this.headGroup.add(this.lowerBeak);

    // Wobbly Wattle beneath beak
    this.wattleGroup.position.set(0, -0.14, 0.28);
    const wattleL = new THREE.Mesh(new THREE.SphereGeometry(0.062, 10, 8), combMat);
    wattleL.scale.set(0.8, 1.35, 0.8);
    wattleL.position.x = 0.04;
    const wattleR = wattleL.clone();
    wattleR.position.x = -0.04;
    this.wattleGroup.add(wattleL, wattleR);
    this.headGroup.add(this.wattleGroup);

    // Comb pivot
    this.combGroup.position.set(0, 0.28, 0.02);
    this.headGroup.add(this.combGroup);

    // 3. Bespoke Skin Accessories
    this.headGroup.add(this.accessoryGroup);
    this.buildAccessory(skin, combMat);

    // 4. Articulated Wings
    const wingGeo = new THREE.SphereGeometry(0.24, 12, 10);
    const lWingMesh = new THREE.Mesh(wingGeo, wingMat);
    lWingMesh.scale.set(0.45, 0.88, 1.32);
    lWingMesh.position.set(0.08, -0.08, -0.02);
    lWingMesh.castShadow = true;
    this.leftWing.add(lWingMesh);
    this.leftWing.position.set(0.4, 0.68, 0.02);
    this.bodyGroup.add(this.leftWing);

    const rWingMesh = new THREE.Mesh(wingGeo, wingMat);
    rWingMesh.scale.set(0.45, 0.88, 1.32);
    rWingMesh.position.set(-0.08, -0.08, -0.02);
    rWingMesh.castShadow = true;
    this.rightWing.add(rWingMesh);
    this.rightWing.position.set(-0.4, 0.68, 0.02);
    this.bodyGroup.add(this.rightWing);

    // 5. Wagging Tail Fan
    this.tailGroup.position.set(0, 0.72, -0.44);
    const tailFeatherGeo = new THREE.CapsuleGeometry(0.075, 0.18, 6, 8);
    for (let i = -1; i <= 1; i++) {
      const feather = new THREE.Mesh(tailFeatherGeo, i === 0 ? bodyMat : wingMat);
      feather.position.set(i * 0.1, Math.abs(i) * -0.03 + 0.06, -0.06);
      feather.rotation.x = -0.58;
      feather.rotation.z = -i * 0.26;
      feather.castShadow = true;
      this.tailGroup.add(feather);
    }
    this.bodyGroup.add(this.tailGroup);

    // 6. Articulated Legs & 3-Toe Feet
    this.buildLeg(this.leftLeg, legMat);
    this.leftLeg.position.set(0.17, 0.28, 0.02);
    this.bodyGroup.add(this.leftLeg);

    this.buildLeg(this.rightLeg, legMat);
    this.rightLeg.position.set(-0.17, 0.28, 0.02);
    this.bodyGroup.add(this.rightLeg);
  }

  private buildLeg(target: THREE.Group, legMat: THREE.MeshStandardMaterial): void {
    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.04, 0.26, 8), legMat);
    shin.position.y = -0.12;
    shin.castShadow = true;
    target.add(shin);

    const toeGeo = new THREE.CapsuleGeometry(0.028, 0.11, 4, 6);
    for (let i = -1; i <= 1; i++) {
      const toe = new THREE.Mesh(toeGeo, legMat);
      toe.rotation.x = Math.PI / 2;
      toe.rotation.z = i * 0.36;
      toe.position.set(i * 0.055, -0.25, 0.08);
      target.add(toe);
    }
  }

  private buildAccessory(
    skin: SkinDefinition,
    combMat: THREE.MeshStandardMaterial,
  ): void {
    // Default triple-scallop comb unless replaced by mohawk / disco / astro
    if (
      skin.accessory === 'classic' ||
      skin.accessory === 'ninja' ||
      skin.accessory === 'royal'
    ) {
      const lobes = [
        { z: 0.11, y: 0.04, r: 0.095 },
        { z: 0.0, y: 0.09, r: 0.11 },
        { z: -0.11, y: 0.04, r: 0.085 },
      ];
      for (const l of lobes) {
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(l.r, 10, 8), combMat);
        mesh.scale.set(0.58, 1.25, 1.0);
        mesh.position.set(0, l.y, l.z);
        mesh.castShadow = true;
        this.combGroup.add(mesh);
      }
    }

    if (skin.accessory === 'mohawk') {
      const spikeMat = this.mats.standard(0xff2a6d, 0.35, 0.1, 0xff2a6d, 0.25);
      for (let i = 0; i < 5; i++) {
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.065, 0.28, 7), spikeMat);
        spike.position.set(0, 0.08 + (i === 2 ? 0.05 : 0), 0.18 - i * 0.09);
        spike.rotation.x = 0.28 - i * 0.22;
        spike.castShadow = true;
        this.combGroup.add(spike);
      }
      // Studded collar
      const collar = new THREE.Mesh(
        new THREE.TorusGeometry(0.28, 0.045, 8, 16),
        this.mats.standard(0x1e222b, 0.4, 0.2),
      );
      collar.rotation.x = Math.PI / 2;
      collar.position.set(0, -0.24, -0.02);
      this.accessoryGroup.add(collar);
    } else if (skin.accessory === 'cyber') {
      const visorMat = this.mats.standard(0x00e5ff, 0.15, 0.2, 0x00d9ff, 1.2);
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.15, 0.22), visorMat);
      visor.position.set(0, 0.07, 0.21);
      this.accessoryGroup.add(visor);

      const stalk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.022, 0.022, 0.26, 6),
        this.mats.chromeMat,
      );
      stalk.position.set(0, 0.14, -0.02);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), visorMat);
      bulb.position.set(0, 0.28, -0.02);
      this.combGroup.add(stalk, bulb);
    } else if (skin.accessory === 'ninja') {
      const bandMat = this.mats.standard(0xe63946, 0.55, 0.05);
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.305, 0.055, 8, 20),
        bandMat,
      );
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 0.15, 0.01);
      this.accessoryGroup.add(band);

      const ribbonGeo = new THREE.BoxGeometry(0.09, 0.03, 0.34);
      for (const side of [-1, 1]) {
        const ribbon = new THREE.Mesh(ribbonGeo, bandMat);
        ribbon.position.set(side * 0.09, 0.14, -0.4);
        ribbon.rotation.y = side * 0.28;
        this.accessoryGroup.add(ribbon);
        this.ninjaRibbons.push(ribbon);
      }
    } else if (skin.accessory === 'disco') {
      const afroMat = this.mats.standard(0x2ec4b6, 0.52, 0.1);
      const afro = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 12), afroMat);
      afro.scale.set(1.18, 0.85, 1.15);
      afro.position.set(0, 0.08, -0.02);
      afro.castShadow = true;
      this.combGroup.add(afro);

      const shadeMat = this.mats.standard(0x181c24, 0.15, 0.5);
      const rimMat = this.mats.standard(0xffbe0b, 0.25, 0.7);
      for (const side of [-1, 1]) {
        const lens = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.05, 12), shadeMat);
        lens.rotation.x = Math.PI / 2;
        lens.position.set(side * 0.16, 0.07, 0.3);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.018, 6, 14), rimMat);
        rim.position.set(side * 0.16, 0.07, 0.32);
        this.accessoryGroup.add(lens, rim);
      }
    } else if (skin.accessory === 'astro') {
      const helmetMat = new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      });
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.45, 18, 14), helmetMat);
      dome.position.set(0, 0.04, 0.04);
      this.accessoryGroup.add(dome);

      const neckRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.32, 0.05, 8, 18),
        this.mats.standard(0xff6b35, 0.4, 0.2),
      );
      neckRing.rotation.x = Math.PI / 2;
      neckRing.position.set(0, -0.24, 0);
      this.accessoryGroup.add(neckRing);

      // Mini jetpack on back
      const pack = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 0.38, 0.2),
        this.mats.standard(0xf1f5f9, 0.35, 0.25),
      );
      pack.position.set(0, 0.66, -0.45);
      pack.castShadow = true;
      this.bodyGroup.add(pack);
    } else if (skin.accessory === 'royal') {
      const goldMat = this.mats.standard(0xffd166, 0.2, 0.78);
      const rubyMat = this.mats.standard(0xe63946, 0.15, 0.2, 0xe63946, 0.45);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.13, 8), goldMat);
      base.position.set(0, 0.06, 0.02);
      this.combGroup.add(base);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const prong = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.14, 6), goldMat);
        prong.position.set(Math.cos(a) * 0.15, 0.17, 0.02 + Math.sin(a) * 0.15);
        this.combGroup.add(prong);
      }
      const gem = new THREE.Mesh(new THREE.OctahedronGeometry(0.055, 0), rubyMat);
      gem.position.set(0, 0.08, 0.2);
      this.combGroup.add(gem);
    }
  }

  public setTargetYaw(yaw: number): void {
    this.targetYaw = yaw;
  }

  public triggerCluck(): void {
    this.cluckOpenTimer = 0.22;
    this.combVel += 7.5;
  }

  public triggerLandingImpact(): void {
    this.landSquash = 1.0;
    this.combVel -= 10.5;
  }

  public triggerCrash(kind: CrashKind, hitVelX: number): void {
    this.crashKind = kind;
    this.crashTimer = 0;
    if (kind === 'pancake') {
      this.dizzyGroup.visible = true;
    } else if (kind === 'tumble') {
      const dir = hitVelX >= 0 ? 1 : -1;
      this.tumbleVel.set(dir * Math.max(9, Math.abs(hitVelX) * 0.9), 8.5, (Math.random() - 0.5) * 4);
      this.tumbleSpin.set(11, 9 * dir, -14 * dir);
    }
  }

  public resetPose(): void {
    this.crashKind = null;
    this.crashTimer = 0;
    this.landSquash = 0;
    this.combJiggle = 0;
    this.combVel = 0;
    this.cluckOpenTimer = 0;
    this.facingYaw = Math.PI;
    this.targetYaw = Math.PI;
    this.squashGroup.scale.set(1, 1, 1);
    this.squashGroup.position.set(0, 0, 0);
    this.squashGroup.rotation.set(0, this.facingYaw, 0);
    this.bodyGroup.position.set(0, 0, 0);
    this.bodyGroup.rotation.set(0, 0, 0);
    this.dizzyGroup.visible = false;
  }

  public setTrafficGlance(nearbyVehicleDeltaX: number | null): void {
    if (nearbyVehicleDeltaX === null) {
      this.lookTargetYaw = 0;
      return;
    }
    this.lookTargetYaw = Math.max(-0.55, Math.min(0.55, -nearbyVehicleDeltaX * 0.14));
  }

  public update(
    dt: number,
    isHopping: boolean,
    hopProgress: number,
    crouchCharge: number,
    powerUps: ActivePowerUps,
  ): void {
    this.elapsed += dt;

    // Power-up visual auras
    this.shieldBubble.visible = powerUps.shield && !this.crashKind;
    if (this.shieldBubble.visible) {
      const s = 1 + Math.sin(this.elapsed * 5.2) * 0.05;
      this.shieldBubble.scale.setScalar(s);
    }

    this.magnetRing.visible = powerUps.magnetTimer > 0 && !this.crashKind;
    if (this.magnetRing.visible) {
      this.magnetRing.rotation.z += dt * 4.5;
      const ms = 0.92 + Math.sin(this.elapsed * 8.0) * 0.14;
      this.magnetRing.scale.setScalar(ms);
    }

    // Invulnerability blink after shield save
    if (powerUps.invulnTimer > 0 && !this.crashKind) {
      this.squashGroup.visible = Math.floor(this.elapsed * 22) % 2 === 0;
    } else {
      this.squashGroup.visible = true;
    }

    // Handle active crash animations
    if (this.crashKind === 'pancake') {
      this.crashTimer += dt;
      const t = Math.min(1, this.crashTimer * 16);
      this.squashGroup.scale.set(1 + t * 0.85, 1 - t * 0.91, 1 + t * 0.85);
      this.dizzyGroup.rotation.y += dt * 4.2;
      this.dizzyGroup.position.y = 0.65 + Math.sin(this.elapsed * 5) * 0.06;
      return;
    }

    if (this.crashKind === 'tumble') {
      this.crashTimer += dt;
      this.tumbleVel.y -= 24 * dt;
      this.squashGroup.position.addScaledVector(this.tumbleVel, dt);
      if (this.squashGroup.position.y < 0.18) {
        this.squashGroup.position.y = 0.18;
        this.tumbleVel.y = Math.abs(this.tumbleVel.y) * 0.42;
        this.tumbleVel.x *= 0.72;
        this.tumbleVel.z *= 0.72;
        this.tumbleSpin.multiplyScalar(0.75);
      }
      this.squashGroup.rotation.x += this.tumbleSpin.x * dt;
      this.squashGroup.rotation.y += this.tumbleSpin.y * dt;
      this.squashGroup.rotation.z += this.tumbleSpin.z * dt;
      return;
    }

    // Smooth shortest-angle yaw rotation toward movement direction
    let diff = this.targetYaw - this.facingYaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.facingYaw += diff * (1 - Math.exp(-22 * dt));
    this.squashGroup.rotation.set(0, this.facingYaw, 0);

    // Secondary spring for comb jiggle
    const springK = 140;
    const damping = 12;
    this.combVel += (-springK * this.combJiggle - damping * this.combVel) * dt;
    this.combJiggle += this.combVel * dt;
    this.combGroup.rotation.x = this.combJiggle * 0.25;
    this.wattleGroup.rotation.x = -this.combJiggle * 0.22;

    // Decay landing impact squash
    this.landSquash = Math.max(0, this.landSquash - dt * 7.5);

    // Compute squash-and-stretch scale
    let sx = 1;
    let sy = 1;
    let sz = 1;

    if (isHopping) {
      // Stretch vertically on launch & descent, slight hover plumpness at apex
      const arcVel = Math.cos(hopProgress * Math.PI);
      const stretch = Math.abs(arcVel) * 0.24;
      sy = 1 + stretch;
      sx = 1 - stretch * 0.45;
      sz = 1 - stretch * 0.45;

      // Energetic double wing-flap mid-air!
      const flap = Math.sin(hopProgress * Math.PI * 4) * 1.05;
      this.leftWing.rotation.z = 0.55 + flap;
      this.rightWing.rotation.z = -(0.55 + flap);

      // Feet tuck cleanly during flight
      this.leftLeg.rotation.x = -0.65;
      this.rightLeg.rotation.x = -0.5;
      this.bodyGroup.rotation.x = arcVel * 0.24;
      this.tailGroup.rotation.x = -0.35 + Math.sin(hopProgress * Math.PI * 3) * 0.25;
    } else if (crouchCharge > 0.01) {
      // Hold-to-crouch anticipation squish + energetic quiver at full charge
      const quiver = crouchCharge > 0.85 ? Math.sin(this.elapsed * 55) * 0.03 : 0;
      sy = 1 - crouchCharge * 0.36;
      sx = 1 + crouchCharge * 0.24 + quiver;
      sz = 1 + crouchCharge * 0.24 - quiver;

      this.leftWing.rotation.z = 0.25 + crouchCharge * 0.35;
      this.rightWing.rotation.z = -(0.25 + crouchCharge * 0.35);
      this.leftLeg.rotation.x = 0.15 * crouchCharge;
      this.rightLeg.rotation.x = 0.15 * crouchCharge;
      this.bodyGroup.rotation.x = 0.12 * crouchCharge;
    } else {
      // Landing rebound + lively idle breathing
      const breath = Math.sin(this.elapsed * 4.2) * 0.03;
      const land = Math.sin(this.landSquash * Math.PI) * 0.22;
      sy = 1 + breath - land;
      sx = 1 - breath * 0.5 + land * 0.6;
      sz = 1 - breath * 0.5 + land * 0.6;

      this.leftWing.rotation.z = 0.1 + Math.sin(this.elapsed * 3.8) * 0.05;
      this.rightWing.rotation.z = -(0.1 + Math.sin(this.elapsed * 3.8) * 0.05);
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
      this.bodyGroup.rotation.x = 0;
      this.tailGroup.rotation.x = Math.sin(this.elapsed * 6.5) * 0.14;

      // Occasional cute idle head peck
      this.peckTimer -= dt;
      if (this.peckTimer <= 0) {
        this.peckProgress += dt * 4.4;
        if (this.peckProgress >= 1) {
          this.peckProgress = 0;
          this.peckTimer = 2.8 + Math.random() * 3.2;
        }
      }
    }

    this.squashGroup.scale.set(sx, sy, sz);

    // Head peck + curious traffic glance
    const peckPitch =
      this.peckProgress > 0 ? Math.sin(this.peckProgress * Math.PI) * 0.55 : 0;
    this.headGroup.rotation.x = peckPitch;
    this.headGroup.rotation.y +=
      (this.lookTargetYaw - this.headGroup.rotation.y) * (1 - Math.exp(-10 * dt));

    // Articulated beak cluck
    if (this.cluckOpenTimer > 0) {
      this.cluckOpenTimer = Math.max(0, this.cluckOpenTimer - dt);
      this.lowerBeak.rotation.x = (this.cluckOpenTimer / 0.22) * 0.52;
    } else {
      this.lowerBeak.rotation.x = 0;
    }

    // Periodic eye blink
    this.blinkTimer -= dt;
    let eyeScaleY = 1;
    if (this.blinkTimer <= 0) {
      if (this.blinkTimer > -0.11) {
        eyeScaleY = 0.12;
      } else {
        this.blinkTimer = 2.2 + Math.random() * 2.8;
      }
    }
    this.leftEye.scale.y = eyeScaleY;
    this.rightEye.scale.y = eyeScaleY;

    // Flutter ninja headband tails in the breeze
    for (let i = 0; i < this.ninjaRibbons.length; i++) {
      this.ninjaRibbons[i].rotation.x =
        Math.sin(this.elapsed * 9 + i * 1.4) * (isHopping ? 0.35 : 0.14);
    }
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }
}
