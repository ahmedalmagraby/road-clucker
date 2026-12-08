import * as THREE from 'three';

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  gravity: number;
  drag: number;
  flutterPhase: number;
}

const MAX_FEATHERS = 240;
const MAX_PUFFS = 180;
const MAX_SPARKLES = 120;
const MAX_SKIDS = 64;

/**
 * Zero-allocation InstancedMesh particle manager driving fluttering 3D feathers,
 * hop dust / vehicle exhaust puffs, corn & near-miss sparkles, and tire skid marks.
 */
export class ParticleSystem {
  public readonly group = new THREE.Group();

  private readonly featherMesh: THREE.InstancedMesh;
  private readonly puffMesh: THREE.InstancedMesh;
  private readonly sparkleMesh: THREE.InstancedMesh;
  private readonly skidMesh: THREE.InstancedMesh;

  private readonly feathers: ParticleSlot[] = [];
  private readonly puffs: ParticleSlot[] = [];
  private readonly sparkles: ParticleSlot[] = [];

  private featherCursor = 0;
  private puffCursor = 0;
  private sparkleCursor = 0;
  private skidCursor = 0;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColor = new THREE.Color();

  constructor() {
    // 1. 3D Feather Blades
    const featherGeo = new THREE.SphereGeometry(0.14, 6, 5);
    featherGeo.scale(0.65, 0.16, 1.8);
    const featherMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.62,
      metalness: 0.04,
    });
    this.featherMesh = new THREE.InstancedMesh(featherGeo, featherMat, MAX_FEATHERS);
    this.featherMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.featherMesh.frustumCulled = false;

    // 2. Dust / Exhaust / Jetpack Puffs
    const puffGeo = new THREE.DodecahedronGeometry(0.22, 0);
    const puffMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.92,
      metalness: 0.0,
    });
    this.puffMesh = new THREE.InstancedMesh(puffGeo, puffMat, MAX_PUFFS);
    this.puffMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffMesh.frustumCulled = false;

    // 3. Near-Miss & Corn Sparkles
    const sparkleGeo = new THREE.OctahedronGeometry(0.16, 0);
    const sparkleMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.sparkleMesh = new THREE.InstancedMesh(sparkleGeo, sparkleMat, MAX_SPARKLES);
    this.sparkleMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.sparkleMesh.frustumCulled = false;

    // 4. Asphalt Tire Skid Decals
    const skidGeo = new THREE.PlaneGeometry(2.6, 0.24).rotateX(-Math.PI / 2);
    const skidMat = new THREE.MeshBasicMaterial({
      color: 0x111827,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.skidMesh = new THREE.InstancedMesh(skidGeo, skidMat, MAX_SKIDS);
    this.skidMesh.frustumCulled = false;

    this.initPool(this.feathers, MAX_FEATHERS, this.featherMesh);
    this.initPool(this.puffs, MAX_PUFFS, this.puffMesh);
    this.initPool(this.sparkles, MAX_SPARKLES, this.sparkleMesh);

    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;

    this.group.add(this.featherMesh, this.puffMesh, this.sparkleMesh, this.skidMesh);
  }

  public clearAll(): void {
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();

    for (let i = 0; i < MAX_FEATHERS; i++) {
      this.feathers[i].active = false;
      this.featherMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < MAX_PUFFS; i++) {
      this.puffs[i].active = false;
      this.puffMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < MAX_SPARKLES; i++) {
      this.sparkles[i].active = false;
      this.sparkleMesh.setMatrixAt(i, this.dummy.matrix);
    }
    for (let i = 0; i < MAX_SKIDS; i++) {
      this.skidMesh.setMatrixAt(i, this.dummy.matrix);
    }

    this.featherMesh.instanceMatrix.needsUpdate = true;
    this.puffMesh.instanceMatrix.needsUpdate = true;
    this.sparkleMesh.instanceMatrix.needsUpdate = true;
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public burstFeathers(
    x: number,
    y: number,
    z: number,
    count: number,
    colors: [number, number],
    speedMultiplier = 1.0,
  ): void {
    for (let i = 0; i < count; i++) {
      const idx = this.featherCursor++ % MAX_FEATHERS;
      const slot = this.feathers[idx];
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.6 + Math.random() * 4.4) * speedMultiplier;

      slot.active = true;
      slot.x = x + (Math.random() - 0.5) * 0.35;
      slot.y = y + Math.random() * 0.45;
      slot.z = z + (Math.random() - 0.5) * 0.35;
      slot.vx = Math.cos(angle) * spd;
      slot.vy = (2.8 + Math.random() * 4.2) * speedMultiplier;
      slot.vz = Math.sin(angle) * spd;
      slot.rx = Math.random() * Math.PI;
      slot.ry = Math.random() * Math.PI;
      slot.rz = Math.random() * Math.PI;
      slot.vrx = (Math.random() - 0.5) * 10;
      slot.vry = (Math.random() - 0.5) * 10;
      slot.vrz = (Math.random() - 0.5) * 10;
      slot.age = 0;
      slot.life = 1.15 + Math.random() * 0.9;
      slot.startScale = 0.85 + Math.random() * 0.55;
      slot.endScale = 0.1;
      slot.gravity = 5.2;
      slot.drag = 2.6;
      slot.flutterPhase = Math.random() * Math.PI * 2;

      this.tmpColor.setHex(colors[i % 2]);
      this.featherMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.featherMesh.instanceColor) {
      this.featherMesh.instanceColor.needsUpdate = true;
    }
  }

  public burstDust(x: number, y: number, z: number, count = 6, colorHex = 0xe8edf3): void {
    for (let i = 0; i < count; i++) {
      const idx = this.puffCursor++ % MAX_PUFFS;
      const slot = this.puffs[idx];
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 1.0 + Math.random() * 1.4;

      slot.active = true;
      slot.x = x + Math.cos(a) * 0.2;
      slot.y = y + 0.14;
      slot.z = z + Math.sin(a) * 0.2;
      slot.vx = Math.cos(a) * spd;
      slot.vy = 0.7 + Math.random() * 0.9;
      slot.vz = Math.sin(a) * spd;
      slot.rx = Math.random() * 3;
      slot.ry = Math.random() * 3;
      slot.rz = 0;
      slot.vrx = 2;
      slot.vry = 2;
      slot.vrz = 0;
      slot.age = 0;
      slot.life = 0.36 + Math.random() * 0.18;
      slot.startScale = 0.75 + Math.random() * 0.35;
      slot.endScale = 0.02;
      slot.gravity = 0.8;
      slot.drag = 3.2;
      slot.flutterPhase = 0;

      this.tmpColor.setHex(colorHex);
      this.puffMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.puffMesh.instanceColor) {
      this.puffMesh.instanceColor.needsUpdate = true;
    }
  }

  public emitExhaust(x: number, y: number, z: number, dir: 1 | -1): void {
    const idx = this.puffCursor++ % MAX_PUFFS;
    const slot = this.puffs[idx];
    slot.active = true;
    slot.x = x;
    slot.y = y;
    slot.z = z + (Math.random() - 0.5) * 0.14;
    slot.vx = -dir * (0.9 + Math.random() * 0.7);
    slot.vy = 0.8 + Math.random() * 0.6;
    slot.vz = (Math.random() - 0.5) * 0.4;
    slot.rx = 0;
    slot.ry = 0;
    slot.rz = 0;
    slot.vrx = 1.2;
    slot.vry = 1.2;
    slot.vrz = 0;
    slot.age = 0;
    slot.life = 0.45 + Math.random() * 0.2;
    slot.startScale = 0.55;
    slot.endScale = 1.15;
    slot.gravity = -0.9;
    slot.drag = 2.0;
    slot.flutterPhase = 0;

    this.tmpColor.setHex(0xdbe4ee);
    this.puffMesh.setColorAt(idx, this.tmpColor);
    if (this.puffMesh.instanceColor) {
      this.puffMesh.instanceColor.needsUpdate = true;
    }
  }

  public burstSparkles(x: number, y: number, z: number, count: number, colorHex: number): void {
    for (let i = 0; i < count; i++) {
      const idx = this.sparkleCursor++ % MAX_SPARKLES;
      const slot = this.sparkles[idx];
      const a = Math.random() * Math.PI * 2;
      const spd = 2.2 + Math.random() * 4.0;

      slot.active = true;
      slot.x = x;
      slot.y = y;
      slot.z = z;
      slot.vx = Math.cos(a) * spd;
      slot.vy = 2.6 + Math.random() * 3.8;
      slot.vz = Math.sin(a) * spd;
      slot.rx = 0;
      slot.ry = 0;
      slot.rz = 0;
      slot.vrx = 8;
      slot.vry = 8;
      slot.vrz = 6;
      slot.age = 0;
      slot.life = 0.48 + Math.random() * 0.25;
      slot.startScale = 0.95 + Math.random() * 0.4;
      slot.endScale = 0.01;
      slot.gravity = 9.5;
      slot.drag = 1.6;
      slot.flutterPhase = 0;

      this.tmpColor.setHex(colorHex);
      this.sparkleMesh.setColorAt(idx, this.tmpColor);
    }
    if (this.sparkleMesh.instanceColor) {
      this.sparkleMesh.instanceColor.needsUpdate = true;
    }
  }

  public stampSkidMarks(x: number, z: number, trackHalfWidth = 0.52): void {
    for (const side of [-1, 1]) {
      const idx = this.skidCursor++ % MAX_SKIDS;
      this.dummy.position.set(x, -0.045, z + side * trackHalfWidth);
      this.dummy.rotation.set(0, 0, 0);
      this.dummy.scale.set(1, 1, 1);
      this.dummy.updateMatrix();
      this.skidMesh.setMatrixAt(idx, this.dummy.matrix);
    }
    this.skidMesh.instanceMatrix.needsUpdate = true;
  }

  public update(dt: number): void {
    this.stepPool(this.feathers, this.featherMesh, dt, true);
    this.stepPool(this.puffs, this.puffMesh, dt, false);
    this.stepPool(this.sparkles, this.sparkleMesh, dt, false);
  }

  private stepPool(
    pool: ParticleSlot[],
    mesh: THREE.InstancedMesh,
    dt: number,
    isFeather: boolean,
  ): void {
    let dirty = false;

    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      dirty = true;

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        this.dummy.scale.setScalar(0);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i, this.dummy.matrix);
        continue;
      }

      const damping = Math.exp(-p.drag * dt);
      p.vx *= damping;
      p.vz *= damping;
      p.vy -= p.gravity * dt;

      if (isFeather) {
        // Gentle air flutter & terminal fall limit for lifelike drifting feathers
        p.vy = Math.max(p.vy, -1.35);
        p.x += (p.vx + Math.sin(p.age * 7.5 + p.flutterPhase) * 0.9) * dt;
        p.z += (p.vz + Math.cos(p.age * 6.2 + p.flutterPhase) * 0.9) * dt;
      } else {
        p.x += p.vx * dt;
        p.z += p.vz * dt;
      }

      p.y += p.vy * dt;
      if (p.y < 0.04) {
        p.y = 0.04;
        p.vy *= -0.15;
        p.vx *= 0.6;
        p.vz *= 0.6;
      }

      p.rx += p.vrx * dt;
      p.ry += p.vry * dt;
      p.rz += p.vrz * dt;

      const t = p.age / p.life;
      const scale = p.startScale + (p.endScale - p.startScale) * (t * t);

      this.dummy.position.set(p.x, p.y, p.z);
      this.dummy.rotation.set(p.rx, p.ry, p.rz);
      this.dummy.scale.setScalar(Math.max(0.001, scale));
      this.dummy.updateMatrix();
      mesh.setMatrixAt(i, this.dummy.matrix);
    }

    if (dirty) {
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  private initPool(
    pool: ParticleSlot[],
    count: number,
    mesh: THREE.InstancedMesh,
  ): void {
    this.dummy.scale.setScalar(0);
    this.dummy.updateMatrix();
    const white = new THREE.Color(0xffffff);
    for (let i = 0; i < count; i++) {
      pool.push({
        active: false,
        x: 0,
        y: -10,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        age: 0,
        life: 1,
        startScale: 1,
        endScale: 0,
        gravity: 5,
        drag: 1,
        flutterPhase: 0,
      });
      mesh.setMatrixAt(i, this.dummy.matrix);
      mesh.setColorAt(i, white);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  public dispose(): void {
    for (const m of [this.featherMesh, this.puffMesh, this.sparkleMesh, this.skidMesh]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
