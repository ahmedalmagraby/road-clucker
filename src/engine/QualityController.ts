import type { QualityPreference } from '../game/types';

export interface QualityProfile {
  tierLabel: 'HIGH' | 'BALANCED' | 'SAVER';
  maxDpr: number;
  shadowMapSize: number;
  ambientParticleScale: number;
}

const TIERS: QualityProfile[] = [
  { tierLabel: 'SAVER', maxDpr: 1.15, shadowMapSize: 512, ambientParticleScale: 0.35 },
  { tierLabel: 'BALANCED', maxDpr: 1.65, shadowMapSize: 1024, ambientParticleScale: 0.72 },
  { tierLabel: 'HIGH', maxDpr: 2.0, shadowMapSize: 2048, ambientParticleScale: 1.0 },
];

/**
 * Monitors rolling frame time and smoothly adapts DPR, shadow resolution,
 * and ambient exhaust particle density to lock 60FPS on both mobile and PC.
 */
export class QualityController {
  private preference: QualityPreference;
  private tierIndex: number;
  private emaFrameMs = 16.67;
  private slowAccumulator = 0;
  private fastAccumulator = 0;

  constructor(preference: QualityPreference) {
    this.preference = preference;
    const isLikelyMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 900 || 'ontouchstart' in window);
    this.tierIndex = this.resolveInitialTier(preference, isLikelyMobile);
  }

  public get fps(): number {
    return Math.min(120, Math.round(1000 / Math.max(8, this.emaFrameMs)));
  }

  public get profile(): QualityProfile {
    return TIERS[this.tierIndex];
  }

  public setPreference(pref: QualityPreference): boolean {
    this.preference = pref;
    const isLikelyMobile =
      typeof window !== 'undefined' &&
      (window.innerWidth <= 900 || 'ontouchstart' in window);
    const next = this.resolveInitialTier(pref, isLikelyMobile);
    const changed = next !== this.tierIndex;
    this.tierIndex = next;
    this.slowAccumulator = 0;
    this.fastAccumulator = 0;
    return changed;
  }

  /**
   * Updates rolling frame time. Returns true if quality tier stepped up or down.
   */
  public recordFrame(dtSeconds: number): boolean {
    const ms = Math.min(80, Math.max(4, dtSeconds * 1000));
    this.emaFrameMs = this.emaFrameMs * 0.92 + ms * 0.08;

    if (this.preference !== 'auto') return false;

    // Step down if sustained below ~48 FPS
    if (this.emaFrameMs > 21.0) {
      this.slowAccumulator += dtSeconds;
      this.fastAccumulator = 0;
      if (this.slowAccumulator > 2.0 && this.tierIndex > 0) {
        this.tierIndex--;
        this.slowAccumulator = 0;
        return true;
      }
    } else if (this.emaFrameMs < 15.2) {
      this.fastAccumulator += dtSeconds;
      this.slowAccumulator = 0;
      if (this.fastAccumulator > 6.5 && this.tierIndex < 2) {
        this.tierIndex++;
        this.fastAccumulator = 0;
        return true;
      }
    } else {
      this.slowAccumulator = Math.max(0, this.slowAccumulator - dtSeconds * 0.5);
    }

    return false;
  }

  private resolveInitialTier(pref: QualityPreference, isMobile: boolean): number {
    if (pref === 'high') return 2;
    if (pref === 'performance') return 0;
    return isMobile ? 1 : 2;
  }
}
