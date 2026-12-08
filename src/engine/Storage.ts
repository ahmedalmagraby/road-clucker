import { SKINS } from '../game/skins';
import type { QualityPreference, SaveData } from '../game/types';

const STORAGE_KEY = 'road_clucker_save_v1';
const VALID_SKIN_IDS = new Set(SKINS.map((s) => s.id));
const VALID_QUALITIES = new Set<QualityPreference>(['auto', 'high', 'performance']);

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

function sanitizeNonNegInt(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val) || val < 0) {
    return fallback;
  }
  return Math.floor(val);
}

function sanitizeBool(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

export function loadSave(): SaveData {
  const defaults = createDefaultSave();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<SaveData> | null;
    if (!parsed || typeof parsed !== 'object') return defaults;

    const rawUnlocked = Array.isArray(parsed.unlockedSkins)
      ? parsed.unlockedSkins.filter(
          (id): id is string => typeof id === 'string' && VALID_SKIN_IDS.has(id),
        )
      : [];
    const unlockedSkins = Array.from(new Set(['classic', ...rawUnlocked]));

    const equippedSkin =
      typeof parsed.equippedSkin === 'string' &&
      unlockedSkins.includes(parsed.equippedSkin)
        ? parsed.equippedSkin
        : 'classic';

    const rawSettings =
      parsed.settings && typeof parsed.settings === 'object'
        ? parsed.settings
        : ({} as Partial<SaveData['settings']>);

    const quality: QualityPreference =
      typeof rawSettings.quality === 'string' &&
      VALID_QUALITIES.has(rawSettings.quality as QualityPreference)
        ? (rawSettings.quality as QualityPreference)
        : defaults.settings.quality;

    return {
      version: 1,
      highScore: sanitizeNonNegInt(parsed.highScore, defaults.highScore),
      totalCorn: sanitizeNonNegInt(parsed.totalCorn, defaults.totalCorn),
      bestCombo: Math.max(1, sanitizeNonNegInt(parsed.bestCombo, defaults.bestCombo)),
      unlockedSkins,
      equippedSkin,
      settings: {
        sfx: sanitizeBool(rawSettings.sfx, defaults.settings.sfx),
        music: sanitizeBool(rawSettings.music, defaults.settings.music),
        haptics: sanitizeBool(rawSettings.haptics, defaults.settings.haptics),
        dpad: sanitizeBool(rawSettings.dpad, defaults.settings.dpad),
        showFps: sanitizeBool(rawSettings.showFps, defaults.settings.showFps),
        quality,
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
