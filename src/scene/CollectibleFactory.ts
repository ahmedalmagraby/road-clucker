import * as THREE from 'three';
import type { PowerUpType } from '../game/types';
import { MaterialLibrary } from './MaterialLibrary';

/**
 * Builds stylized rotating Golden Corn and glowing Power-Up tokens.
 * All geometries are shared once on construction — zero GPU leaks on lane recycle.
 */
export class CollectibleFactory {
  private readonly mats: MaterialLibrary;

  private readonly cobGeo = new THREE.CapsuleGeometry(0.17, 0.36, 6, 10);
  private readonly huskGeo = new THREE.ConeGeometry(0.18, 0.42, 6);
  private readonly haloGeo = new THREE.TorusGeometry(0.45, 0.045, 6, 18);
  private readonly shieldGeo = new THREE.OctahedronGeometry(0.32, 1);
  private readonly magnetArcGeo = new THREE.TorusGeometry(0.24, 0.09, 8, 16, Math.PI);
  private readonly magnetTipGeo = new THREE.BoxGeometry(0.16, 0.22, 0.16);
  private readonly hourglassConeGeo = new THREE.ConeGeometry(0.24, 0.34, 6);

  constructor(mats: MaterialLibrary) {
    this.mats = mats;
    this.haloGeo.rotateX(Math.PI / 2);
  }

  public createCorn(): THREE.Group {
    const g = new THREE.Group();

    const cobMat = this.mats.standard(0xffca3a, 0.32, 0.16, 0xffb703, 0.35);
    const cob = new THREE.Mesh(this.cobGeo, cobMat);
    cob.rotation.z = 0.28;
    cob.castShadow = true;
    g.add(cob);

    const huskMat = this.mats.standard(0x52b788, 0.65, 0.04);
    for (const side of [-1, 1]) {
      const leaf = new THREE.Mesh(this.huskGeo, huskMat);
      leaf.position.set(side * 0.12, -0.14, 0);
      leaf.rotation.z = side * 0.55 + 0.28;
      g.add(leaf);
    }

    return g;
  }

  public createPowerUp(type: PowerUpType): THREE.Group {
    const g = new THREE.Group();

    const colorMap: Record<PowerUpType, number> = {
      shield: 0xffc300,
      magnet: 0x00bbf9,
      slowmo: 0x2ec4b6,
    };

    const color = colorMap[type];
    const coreMat = this.mats.standard(color, 0.22, 0.32, color, 0.85);
    const ringMat = this.mats.basic(color, 0.85);

    if (type === 'shield') {
      const emblem = new THREE.Mesh(this.shieldGeo, coreMat);
      emblem.scale.set(1.0, 1.18, 0.52);
      emblem.castShadow = true;
      g.add(emblem);
    } else if (type === 'magnet') {
      const arc = new THREE.Mesh(
        this.magnetArcGeo,
        this.mats.standard(0xe63946, 0.28, 0.25, 0xe63946, 0.4),
      );
      arc.position.y = 0.06;
      for (const sx of [-0.24, 0.24]) {
        const tip = new THREE.Mesh(this.magnetTipGeo, this.mats.chromeMat);
        tip.position.set(sx, -0.06, 0);
        g.add(tip);
      }
      g.add(arc);
    } else {
      const top = new THREE.Mesh(this.hourglassConeGeo, coreMat);
      top.rotation.x = Math.PI;
      top.position.y = 0.16;
      const bot = new THREE.Mesh(this.hourglassConeGeo, coreMat);
      bot.position.y = -0.16;
      g.add(top, bot);
    }

    const halo = new THREE.Mesh(this.haloGeo, ringMat);
    halo.position.y = -0.36;
    g.add(halo);

    return g;
  }

  public dispose(): void {
    this.cobGeo.dispose();
    this.huskGeo.dispose();
    this.haloGeo.dispose();
    this.shieldGeo.dispose();
    this.magnetArcGeo.dispose();
    this.magnetTipGeo.dispose();
    this.hourglassConeGeo.dispose();
  }
}
