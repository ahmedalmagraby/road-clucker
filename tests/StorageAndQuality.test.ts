import { describe, expect, it } from 'vitest';
import { QualityController } from '../src/engine/QualityController';
import { loadSave } from '../src/engine/Storage';

describe('Storage & QualityController', () => {
  it('sanitizes corrupted or out-of-range localStorage save payloads safely', () => {
    window.localStorage.setItem(
      'road_clucker_save_v1',
      JSON.stringify({
        highScore: -50,
        totalCorn: 'NaN',
        bestCombo: 0,
        unlockedSkins: ['classic', 'nonexistent_skin'],
        equippedSkin: 'hacker_skin',
        settings: {
          sfx: 'yes',
          quality: 'ultra_invalid',
        },
      }),
    );

    const loaded = loadSave();
    expect(loaded.highScore).toBe(0);
    expect(loaded.totalCorn).toBe(0);
    expect(loaded.bestCombo).toBe(1);
    expect(loaded.unlockedSkins).toEqual(['classic']);
    expect(loaded.equippedSkin).toBe('classic');
    expect(loaded.settings.sfx).toBe(true);
    expect(loaded.settings.quality).toBe('auto');

    window.localStorage.removeItem('road_clucker_save_v1');
  });

  it('recovers quality tier upward on steady 60Hz VSync (~16.67ms) after a temporary stall', () => {
    const qc = new QualityController('auto');
    // Force step down through both tiers (HIGH -> BALANCED -> SAVER) via 6s of slow frames
    for (let i = 0; i < 200; i++) {
      qc.recordFrame(0.03);
    }
    expect(qc.profile.tierLabel).toBe('SAVER');

    // Feed steady 60Hz VSync frames (16.67ms) — must step back up cleanly!
    let steppedUp = false;
    for (let i = 0; i < 450; i++) {
      if (qc.recordFrame(1 / 60)) steppedUp = true;
    }
    expect(steppedUp).toBe(true);
    expect(qc.profile.tierLabel).not.toBe('SAVER');
  });
});
