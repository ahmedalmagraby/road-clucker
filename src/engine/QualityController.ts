import type { QualityPreference } from '../game/types';

export interface QualityProfile {
  tierLabel: 'HIGH' | 'BALANCED' | 'SAVER';
  maxDpr: number;
  shadowMapSize: number;
  shadowFrustumHalfSize: number;
  ambientParticleScale: number;
}

const TIERS: QualityProfile[] = [
  {
    tierLabel: 'SAVER',
    maxDpr: 1.25,
    shadowMapSize: 512,
    shadowFrustumHalfSize: 16,
    ambientParticleScale: 0.4,
  },
  {
    tierLabel: 'BALANCED',
    maxDpr: 1.7,
    shadowMapSize: 1024,
    shadowFrustumHalfSize: 19,
    ambientParticleScale: 0.75,
  },
  {
    tierLabel: 'HIGH',
    maxDpr: 2.0,
    shadowMapSize: 2048,
    shadowFrustumHalfSize: 22,
    ambientParticleScale: 1.0,
  },
];

function detectMobileViewport(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(pointer: coarse)').matches;
  return window.innerWidth <= 820 || coarse;
}

/**
 * Monitors rolling active-gameplay frame time and smoothly adapts DPR,
 * shadow resolution, and particle density to sustain 60FPS on mobile and PC.
 */
export class QualityController {
  private preference: QualityPreference;
  private tierIndex: number;
  private emaFrameMs = 16.67;
  private slowAccumulator = 0;
  private fastAccumulator = 0;

  constructor(preference: QualityPreference) {
    this.preference = preference;
    this.tierIndex = this.resolveInitialTier(preference, detectMobileViewport());
  }

  public get fps(): number {
    return Math.min(144, Math.round(1000 / Math.max(6.9, this.emaFrameMs)));
  }

  public get profile(): QualityProfile {
    return TIERS[this.tierIndex];
  }

  public setPreference(pref: QualityPreference): boolean {
    this.preference = pref;
    const next = this.resolveInitialTier(pref, detectMobileViewport());
    const changed = next !== this.tierIndex;
    this.tierIndex = next;
    this.slowAccumulator = 0;
    this.fastAccumulator = 0;
    return changed;
  }

  /**
   * Records an active frame delta. Returns true if quality tier changed.
   * Uses 17.6ms step-up hysteresis so 60Hz VSync monitors (~16.67ms) can
   * cleanly recover after any temporary frame dip.
   */
  public recordFrame(dtSeconds: number): boolean {
    const ms = Math.min(80, Math.max(4, dtSeconds * 1000));
    this.emaFrameMs = this.emaFrameMs * 0.92 + ms * 0.08;

    if (this.preference !== 'auto') return false;

    if (this.emaFrameMs > 22.0) {
      this.slowAccumulator += dtSeconds;
      this.fastAccumulator = 0;
      if (this.slowAccumulator > 2.2 && this.tierIndex > 0) {
        this.tierIndex--;
        this.slowAccumulator = 0;
        return true;
      }
    } else if (this.emaFrameMs < 17.6) {
      this.fastAccumulator += dtSeconds;
      this.slowAccumulator = 0;
      if (this.fastAccumulator > 5.0 && this.tierIndex < 2) {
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
