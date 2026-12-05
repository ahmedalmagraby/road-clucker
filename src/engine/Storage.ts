import type { SaveData } from '../game/types';

const STORAGE_KEY = 'road_clucker_save_v1';

export function createDefaultSave(): SaveData {
  return {
    version: 1,
    highScore: 0,
    totalCorn: 0,
    bestCombo: 1,
    unlockedSkins: ['classic'],
    equippedSkin: 'classic',
    settings: {
      sfx: true,
      music: true,
      haptics: true,
      dpad: false,
      showFps: false,
      quality: 'auto',
    },
  };
}

export function loadSave(): SaveData {
  const defaults = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      ...defaults,
      ...parsed,
      unlockedSkins:
        Array.isArray(parsed.unlockedSkins) && parsed.unlockedSkins.length > 0
          ? Array.from(new Set(['classic', ...parsed.unlockedSkins]))
          : defaults.unlockedSkins,
      settings: {
        ...defaults.settings,
        ...(parsed.settings ?? {}),
      },
    };
  } catch {
    return defaults;
  }
}

export function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore private-browsing quota errors gracefully
  }
}
