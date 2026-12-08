import type { GameEngine, HudSnapshot } from '../engine/GameEngine';
import { SKINS } from '../game/skins';
import type {
  Direction,
  QualityPreference,
  SaveData,
  SkinDefinition,
} from '../game/types';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

function hexCss(hex: number): string {
  return `#${hex.toString(16).padStart(6, '0')}`;
}

/**
 * Generates an expressive inline SVG portrait reflecting each skin's actual 3D
 * silhouette and bespoke accessories (mohawk, cyber visor, ninja headband,
 * disco afro/shades, astro bubble helmet, royal jeweled crown).
 */
function buildSkinPortraitSvg(skin: SkinDefinition): string {
  const body = hexCss(skin.bodyColor);
  const comb = hexCss(skin.combColor);
  const beak = hexCss(skin.beakColor);

  let topAccessory = '';
  let faceOverlay = '';

  switch (skin.accessory) {
    case 'classic':
      topAccessory = `
        <path d="M23 16 C23 9, 30 9, 31 14 C33 8, 41 9, 40 16 C44 13, 47 18, 42 22 L22 22 Z" fill="${comb}"/>
      `;
      break;
    case 'mohawk':
      topAccessory = `
        <polygon points="24,20 27,7 31,18" fill="${comb}"/>
        <polygon points="29,18 33,5 37,18" fill="${comb}"/>
        <polygon points="35,19 40,8 42,20" fill="${comb}"/>
      `;
      faceOverlay = `
        <path d="M20 46 Q32 51 44 46" stroke="#1e222b" stroke-width="4" fill="none" stroke-linecap="round"/>
        <circle cx="26" cy="48" r="1.4" fill="#e2e8f0"/>
        <circle cx="32" cy="49" r="1.4" fill="#e2e8f0"/>
        <circle cx="38" cy="48" r="1.4" fill="#e2e8f0"/>
      `;
      break;
    case 'cyber':
      topAccessory = `
        <line x1="32" y1="18" x2="32" y2="8" stroke="#94a3b8" stroke-width="2.5"/>
        <circle cx="32" cy="7" r="3.4" fill="#00e5ff"/>
      `;
      faceOverlay = `
        <rect x="17" y="25" width="30" height="8.5" rx="4.2" fill="#00e5ff" stroke="#0284c7" stroke-width="1.5"/>
        <line x1="21" y1="28.5" x2="43" y2="28.5" stroke="#ffffff" stroke-width="1.4" opacity="0.8"/>
      `;
      break;
    case 'ninja':
      topAccessory = `
        <rect x="16" y="20" width="32" height="6" rx="3" fill="${comb}"/>
        <path d="M46 22 L56 17 L55 23 L46 24 Z" fill="${comb}"/>
        <path d="M46 24 L57 26 L54 31 L45 26 Z" fill="${comb}"/>
      `;
      break;
    case 'disco':
      topAccessory = `
        <ellipse cx="32" cy="15" rx="15" ry="9" fill="#2ec4b6"/>
      `;
      faceOverlay = `
        <circle cx="25" cy="29.5" r="5.2" fill="#181c24" stroke="#ffbe0b" stroke-width="2"/>
        <circle cx="39" cy="29.5" r="5.2" fill="#181c24" stroke="#ffbe0b" stroke-width="2"/>
        <line x1="30.2" y1="29.5" x2="33.8" y2="29.5" stroke="#ffbe0b" stroke-width="2"/>
      `;
      break;
    case 'astro':
      faceOverlay = `
        <circle cx="32" cy="31" r="21" fill="rgba(186,230,253,0.34)" stroke="#7dd3fc" stroke-width="2.2"/>
        <path d="M19 20 Q23 14 30 14" stroke="#ffffff" stroke-width="2.4" fill="none" stroke-linecap="round" opacity="0.85"/>
        <path d="M18 46 Q32 52 46 46" stroke="#ff6b35" stroke-width="4" fill="none" stroke-linecap="round"/>
      `;
      break;
    case 'royal':
      topAccessory = `
        <polygon points="20,21 22,10 28,16 32,7 36,16 42,10 44,21" fill="#ffd166" stroke="#d97706" stroke-width="1.4" stroke-linejoin="round"/>
        <circle cx="32" cy="17" r="2.4" fill="#e63946"/>
      `;
      break;
  }

  const eyes =
    skin.accessory === 'cyber' || skin.accessory === 'disco'
      ? ''
      : `
        <circle cx="24.5" cy="29.5" r="3" fill="#161a22"/>
        <circle cx="25.5" cy="28.4" r="1.05" fill="#ffffff"/>
        <circle cx="39.5" cy="29.5" r="3" fill="#161a22"/>
        <circle cx="40.5" cy="28.4" r="1.05" fill="#ffffff"/>
      `;

  return `
    <svg class="skin-portrait-svg" viewBox="0 0 64 56" width="56" height="49" aria-hidden="true">
      ${topAccessory}
      <circle cx="32" cy="33" r="16" fill="${body}" stroke="rgba(20,29,46,0.12)" stroke-width="1.5"/>
      ${eyes}
      <polygon points="27,34 37,34 32,42" fill="${beak}"/>
      ${faceOverlay}
    </svg>
  `;
}

/**
 * Lightweight zero-framework DOM HUD controller.
 * Diffs HUD numbers and style attributes before touching DOM to avoid layout churn at 60FPS.
 */
export class HudController {
  private engine: GameEngine | null = null;

  private readonly gameplayHud = mustGet<HTMLElement>('gameplay-hud');
  private readonly hudScore = mustGet<HTMLElement>('hud-score');
  private readonly hudBest = mustGet<HTMLElement>('hud-best');
  private readonly hudZoneTag = mustGet<HTMLElement>('hud-zone-tag');
  private readonly hudCorn = mustGet<HTMLElement>('hud-corn');
  private readonly comboPill = mustGet<HTMLElement>('combo-pill');
  private readonly comboMult = mustGet<HTMLElement>('combo-multiplier');
  private readonly comboBar = mustGet<HTMLElement>('combo-bar');
  private readonly powerupStack = mustGet<HTMLElement>('powerup-stack');
  private readonly fpsBadge = mustGet<HTMLElement>('fps-badge');

  private readonly slowmoVignette = mustGet<HTMLElement>('slowmo-vignette');
  private readonly dangerVignette = mustGet<HTMLElement>('danger-vignette');
  private readonly floatingLayer = mustGet<HTMLElement>('floating-layer');
  private readonly zoneBanner = mustGet<HTMLElement>('zone-banner');
  private readonly zoneBannerKicker = mustGet<HTMLElement>('zone-banner-kicker');
  private readonly zoneBannerName = mustGet<HTMLElement>('zone-banner-name');

  private readonly titleOverlay = mustGet<HTMLElement>('title-overlay');
  private readonly titleCorn = mustGet<HTMLElement>('title-corn');
  private readonly titleBest = mustGet<HTMLElement>('title-best');
  private readonly rosterCountBadge = mustGet<HTMLElement>('roster-count-badge');

  private readonly pauseOverlay = mustGet<HTMLElement>('pause-overlay');
  private readonly gameoverOverlay = mustGet<HTMLElement>('gameover-overlay');
  private readonly gameoverBadge = mustGet<HTMLElement>('gameover-badge');
  private readonly gameoverCause = mustGet<HTMLElement>('gameover-cause');
  private readonly gameoverScoreVal = mustGet<HTMLElement>('gameover-score-val');
  private readonly gameoverBestVal = mustGet<HTMLElement>('gameover-best-val');
  private readonly gameoverCornVal = mustGet<HTMLElement>('gameover-corn-val');
  private readonly gameoverNearMissVal = mustGet<HTMLElement>('gameover-nearmiss-val');

  private readonly rosterOverlay = mustGet<HTMLElement>('roster-overlay');
  private readonly rosterCorn = mustGet<HTMLElement>('roster-corn');
  private readonly rosterGrid = mustGet<HTMLElement>('roster-grid');

  private readonly settingsOverlay = mustGet<HTMLElement>('settings-overlay');
  private readonly dpadOverlay = mustGet<HTMLElement>('dpad-overlay');
  private readonly btnMuteQuick = mustGet<HTMLButtonElement>('btn-mute-quick');

  private readonly toggleSfx = mustGet<HTMLInputElement>('toggle-sfx');
  private readonly toggleMusic = mustGet<HTMLInputElement>('toggle-music');
  private readonly toggleHaptics = mustGet<HTMLInputElement>('toggle-haptics');
  private readonly toggleDpad = mustGet<HTMLInputElement>('toggle-dpad');
  private readonly toggleFps = mustGet<HTMLInputElement>('toggle-fps');
  private readonly qualityButtons = Array.from(
    document.querySelectorAll<HTMLButtonElement>('[data-quality]'),
  );

  // Cached values for diff-checked zero-thrash updates
  private prevState = '';
  private prevSettingsOpen = false;
  private prevScore = -1;
  private prevBest = -1;
  private prevCorn = -1;
  private prevZone = '';
  private prevPowerupHtml = '';
  private prevFpsText = '';
  private prevDangerOpacity = '';
  private prevSlowMo = false;
  private prevComboMult = -1;
  private zoneBannerTimer = 0;

  public bind(engine: GameEngine): void {
    this.engine = engine;

    const bindClick = (id: string, handler: () => void) => {
      mustGet(id).addEventListener('click', (e) => {
        (e.currentTarget as HTMLElement).blur();
        handler();
      });
    };

    bindClick('btn-play', () => this.engine?.startNewRun(true));
    bindClick('btn-open-roster', () => this.engine?.openRoster());
    bindClick('btn-gameover-roster', () => this.engine?.openRoster());
    bindClick('btn-close-roster', () => this.engine?.closeRoster());
    bindClick('btn-pause', () => this.engine?.togglePause());
    bindClick('btn-resume', () => this.engine?.togglePause());
    bindClick('btn-quit-title', () => this.engine?.resetWorldToTitle());
    bindClick('btn-restart', () => this.engine?.startNewRun(false));
    bindClick('btn-gameover-home', () => this.engine?.resetWorldToTitle());
    bindClick('btn-mute-quick', () => this.engine?.toggleQuickMute());
    bindClick('btn-title-settings', () => this.engine?.openSettings());
    bindClick('btn-pause-settings', () => this.engine?.openSettings());
    bindClick('btn-close-settings', () => this.engine?.closeSettings());

    this.toggleSfx.addEventListener('change', () => {
      this.toggleSfx.blur();
      this.engine?.updateSettings({ sfx: this.toggleSfx.checked });
    });
    this.toggleMusic.addEventListener('change', () => {
      this.toggleMusic.blur();
      this.engine?.updateSettings({ music: this.toggleMusic.checked });
    });
    this.toggleHaptics.addEventListener('change', () => {
      this.toggleHaptics.blur();
      this.engine?.updateSettings({ haptics: this.toggleHaptics.checked });
    });
    this.toggleDpad.addEventListener('change', () => {
      this.toggleDpad.blur();
      this.engine?.updateSettings({ dpad: this.toggleDpad.checked });
    });
    this.toggleFps.addEventListener('change', () => {
      this.toggleFps.blur();
      this.engine?.updateSettings({ showFps: this.toggleFps.checked });
    });

    for (const btn of this.qualityButtons) {
      btn.addEventListener('click', () => {
        btn.blur();
        const quality = btn.dataset.quality as QualityPreference | undefined;
        if (quality) this.engine?.updateSettings({ quality });
      });
    }

    const dpadBindings: Array<[string, Direction]> = [
      ['dpad-up', 'up'],
      ['dpad-down', 'down'],
      ['dpad-left', 'left'],
      ['dpad-right', 'right'],
    ];
    for (const [id, dir] of dpadBindings) {
      mustGet(id).addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.engine?.triggerDpadDirection(dir);
      });
    }
  }

  public syncSave(save: SaveData): void {
    this.titleCorn.textContent = String(save.totalCorn);
    this.rosterCorn.textContent = String(save.totalCorn);
    this.titleBest.textContent = String(save.highScore);
    this.rosterCountBadge.textContent = `${save.unlockedSkins.length}/${SKINS.length}`;

    this.toggleSfx.checked = save.settings.sfx;
    this.toggleMusic.checked = save.settings.music;
    this.toggleHaptics.checked = save.settings.haptics;
    this.toggleDpad.checked = save.settings.dpad;
    this.toggleFps.checked = save.settings.showFps;

    this.fpsBadge.classList.toggle('hidden', !save.settings.showFps);

    const isMuted = !save.settings.sfx && !save.settings.music;
    const waves = this.btnMuteQuick.querySelector('.sound-waves');
    const mutedCross = this.btnMuteQuick.querySelector('.sound-muted');
    waves?.classList.toggle('hidden', isMuted);
    mutedCross?.classList.toggle('hidden', !isMuted);

    for (const btn of this.qualityButtons) {
      btn.classList.toggle('active', btn.dataset.quality === save.settings.quality);
    }

    this.renderRoster(save);
  }

  public update(snap: HudSnapshot): void {
    if (snap.settingsOpen !== this.prevSettingsOpen) {
      this.prevSettingsOpen = snap.settingsOpen;
      this.settingsOverlay.classList.toggle('hidden', !snap.settingsOpen);
    }

    if (snap.state !== this.prevState) {
      this.prevState = snap.state;
      const showHud =
        snap.state === 'PLAYING' ||
        snap.state === 'PAUSED' ||
        snap.state === 'CRASHING' ||
        snap.state === 'HAWK_SNATCH';

      this.gameplayHud.classList.toggle('hidden', !showHud);
      this.titleOverlay.classList.toggle('hidden', snap.state !== 'TITLE');
      this.pauseOverlay.classList.toggle('hidden', snap.state !== 'PAUSED');
      this.gameoverOverlay.classList.toggle('hidden', snap.state !== 'GAME_OVER');
      this.rosterOverlay.classList.toggle('hidden', snap.state !== 'ROSTER');

      if (snap.state === 'GAME_OVER') {
        this.gameoverCause.textContent = snap.crashHeadline;
        this.gameoverScoreVal.textContent = String(snap.score);
        this.gameoverBestVal.textContent = String(snap.highScore);
        this.gameoverCornVal.textContent = `+${snap.runCorn}`;
        this.gameoverNearMissVal.textContent = String(snap.runNearMisses);
        this.gameoverBadge.classList.toggle('hidden', !snap.isNewBest);
      }
    }

    const showDpad =
      snap.state === 'PLAYING' &&
      !snap.settingsOpen &&
      Boolean(this.engine?.save.settings.dpad);
    this.dpadOverlay.classList.toggle('hidden', !showDpad);

    if (snap.score !== this.prevScore) {
      this.prevScore = snap.score;
      this.hudScore.textContent = String(snap.score);
    }
    if (snap.highScore !== this.prevBest) {
      this.prevBest = snap.highScore;
      this.hudBest.textContent = String(snap.highScore);
    }
    if (snap.totalCorn !== this.prevCorn) {
      this.prevCorn = snap.totalCorn;
      this.hudCorn.textContent = String(snap.totalCorn);
    }
    if (snap.zoneShortLabel !== this.prevZone) {
      this.prevZone = snap.zoneShortLabel;
      this.hudZoneTag.textContent = snap.zoneShortLabel;
    }

    const showCombo = snap.comboMultiplier > 1 && snap.comboNormalized > 0;
    this.comboPill.classList.toggle('hidden', !showCombo);
    if (showCombo) {
      if (snap.comboMultiplier !== this.prevComboMult) {
        this.prevComboMult = snap.comboMultiplier;
        this.comboMult.textContent = `×${snap.comboMultiplier}`;
      }
      this.comboBar.style.transform = `scaleX(${snap.comboNormalized.toFixed(2)})`;
    } else {
      this.prevComboMult = -1;
    }

    let powerHtml = '';
    if (snap.powerUps.shield) {
      powerHtml += `<span class="powerup-pill powerup-pill--shield">🛡️ SHIELD</span>`;
    }
    if (snap.powerUps.magnetTimer > 0) {
      powerHtml += `<span class="powerup-pill powerup-pill--magnet">🧲 ${snap.powerUps.magnetTimer.toFixed(1)}s</span>`;
    }
    if (snap.powerUps.slowmoTimer > 0) {
      powerHtml += `<span class="powerup-pill powerup-pill--slowmo">⏳ ${snap.powerUps.slowmoTimer.toFixed(1)}s</span>`;
    }
    if (powerHtml !== this.prevPowerupHtml) {
      this.prevPowerupHtml = powerHtml;
      this.powerupStack.innerHTML = powerHtml;
    }

    if (snap.slowMoActive !== this.prevSlowMo) {
      this.prevSlowMo = snap.slowMoActive;
      this.slowmoVignette.classList.toggle('active', snap.slowMoActive);
    }

    const dangerOp =
      snap.dangerIntensity > 0.02 ? (snap.dangerIntensity * 0.9).toFixed(2) : '0';
    if (dangerOp !== this.prevDangerOpacity) {
      this.prevDangerOpacity = dangerOp;
      this.dangerVignette.style.opacity = dangerOp;
    }

    if (this.engine?.save.settings.showFps) {
      const fpsText = `${snap.fps} FPS · ${snap.qualityTier}`;
      if (fpsText !== this.prevFpsText) {
        this.prevFpsText = fpsText;
        this.fpsBadge.textContent = fpsText;
      }
    }
  }

  public showZoneBanner(zoneName: string, kicker: string): void {
    this.zoneBannerKicker.textContent = kicker;
    this.zoneBannerName.textContent = zoneName;
    this.zoneBanner.classList.add('visible');
    window.clearTimeout(this.zoneBannerTimer);
    this.zoneBannerTimer = window.setTimeout(() => {
      this.zoneBanner.classList.remove('visible');
    }, 2400);
  }

  public showFloatingCallout(
    screenX: number,
    screenY: number,
    text: string,
    variant: 'corn' | 'near' | 'power' | 'shield',
  ): void {
    const el = document.createElement('div');
    el.className = `floating-callout floating-callout--${variant}`;
    el.textContent = text;
    el.style.left = `${Math.round(screenX)}px`;
    el.style.top = `${Math.round(screenY)}px`;
    this.floatingLayer.appendChild(el);
    window.setTimeout(() => el.remove(), 860);
  }

  private renderRoster(save: SaveData): void {
    this.rosterGrid.innerHTML = '';

    for (const skin of SKINS) {
      const unlocked = save.unlockedSkins.includes(skin.id);
      const equipped = save.equippedSkin === skin.id;
      const canAfford = save.totalCorn >= skin.cost;

      const card = document.createElement('article');
      card.className = `skin-card${equipped ? ' skin-card--equipped' : ''}`;

      const btnClass = equipped
        ? 'skin-card__btn--active'
        : unlocked
          ? 'skin-card__btn--equip'
          : canAfford
            ? 'skin-card__btn--buy'
            : 'skin-card__btn--locked';

      const btnText = equipped
        ? 'EQUIPPED'
        : unlocked
          ? 'EQUIP'
          : `🌽 ${skin.cost}`;

      card.innerHTML = `
        <div>
          <div class="skin-card__swatch" style="background: ${skin.previewGradient}">
            ${buildSkinPortraitSvg(skin)}
          </div>
          <h3 class="skin-card__name">${skin.name}</h3>
          <p class="skin-card__tagline">${skin.tagline}</p>
        </div>
        <button
          id="skin-btn-${skin.id}"
          class="skin-card__btn ${btnClass}"
          type="button"
          ${!unlocked && !canAfford ? 'disabled' : ''}
        >${btnText}</button>
      `;

      const actionBtn = card.querySelector('button');
      actionBtn?.addEventListener('click', () => {
        actionBtn.blur();
        this.engine?.selectOrUnlockSkin(skin.id);
      });

      this.rosterGrid.appendChild(card);
    }
  }
}
