import type { GameEngine, HudSnapshot } from '../engine/GameEngine';
import { SKINS } from '../game/skins';
import type { Direction, QualityPreference, SaveData } from '../game/types';

function mustGet<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing required DOM element #${id}`);
  return el as T;
}

/**
 * Lightweight zero-framework DOM HUD controller.
 * Diffs HUD numbers before touching DOM textContent to avoid layout churn during 60FPS play.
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

  // Cached values for diff-checked updates
  private prevState = '';
  private prevScore = -1;
  private prevBest = -1;
  private prevCorn = -1;
  private prevZone = '';
  private prevPowerupHtml = '';
  private prevFpsText = '';
  private zoneBannerTimer = 0;

  public bind(engine: GameEngine): void {
    this.engine = engine;

    mustGet('btn-play').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.engine?.startNewRun(true);
    });

    mustGet('btn-open-roster').addEventListener('click', () => {
      this.engine?.openRoster();
    });

    mustGet('btn-gameover-roster').addEventListener('click', () => {
      this.engine?.openRoster();
    });

    mustGet('btn-close-roster').addEventListener('click', () => {
      this.engine?.closeRoster();
    });

    mustGet('btn-pause').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.engine?.togglePause();
    });

    mustGet('btn-resume').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.engine?.togglePause();
    });

    mustGet('btn-quit-title').addEventListener('click', () => {
      this.engine?.resetWorldToTitle();
    });

    mustGet('btn-restart').addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement).blur();
      this.engine?.startNewRun(false);
    });

    mustGet('btn-gameover-home').addEventListener('click', () => {
      this.engine?.resetWorldToTitle();
    });

    this.btnMuteQuick.addEventListener('click', () => {
      this.engine?.toggleQuickMute();
    });

    const openSettings = () => {
      this.settingsOverlay.classList.remove('hidden');
    };
    mustGet('btn-title-settings').addEventListener('click', openSettings);
    mustGet('btn-pause-settings').addEventListener('click', openSettings);
    mustGet('btn-close-settings').addEventListener('click', () => {
      this.settingsOverlay.classList.add('hidden');
    });

    // Settings controls
    this.toggleSfx.addEventListener('change', () => {
      this.engine?.updateSettings({ sfx: this.toggleSfx.checked });
    });
    this.toggleMusic.addEventListener('change', () => {
      this.engine?.updateSettings({ music: this.toggleMusic.checked });
    });
    this.toggleHaptics.addEventListener('change', () => {
      this.engine?.updateSettings({ haptics: this.toggleHaptics.checked });
    });
    this.toggleDpad.addEventListener('change', () => {
      this.engine?.updateSettings({ dpad: this.toggleDpad.checked });
    });
    this.toggleFps.addEventListener('change', () => {
      this.engine?.updateSettings({ showFps: this.toggleFps.checked });
    });

    for (const btn of this.qualityButtons) {
      btn.addEventListener('click', () => {
        const quality = btn.dataset.quality as QualityPreference | undefined;
        if (quality) this.engine?.updateSettings({ quality });
      });
    }

    // D-Pad buttons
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
    // State overlay visibility transitions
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

    // D-pad visible during PLAYING when enabled in settings
    const showDpad =
      snap.state === 'PLAYING' && Boolean(this.engine?.save.settings.dpad);
    this.dpadOverlay.classList.toggle('hidden', !showDpad);

    // Numeric diff updates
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

    // Near-Miss Combo Pill
    const showCombo = snap.comboMultiplier > 1 && snap.comboNormalized > 0;
    this.comboPill.classList.toggle('hidden', !showCombo);
    if (showCombo) {
      this.comboMult.textContent = `×${snap.comboMultiplier}`;
      this.comboBar.style.transform = `scaleX(${snap.comboNormalized.toFixed(3)})`;
    }

    // Active Power-Up pills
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

    // Subtle visual vignettes
    this.slowmoVignette.classList.toggle('active', snap.slowMoActive);
    this.dangerVignette.style.opacity =
      snap.dangerIntensity > 0.02 ? (snap.dangerIntensity * 0.9).toFixed(2) : '0';

    // FPS counter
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

      const bodyCss = `#${skin.bodyColor.toString(16).padStart(6, '0')}`;
      const combCss = `#${skin.combColor.toString(16).padStart(6, '0')}`;
      const beakCss = `#${skin.beakColor.toString(16).padStart(6, '0')}`;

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
            <div class="skin-card__avatar" style="background: ${bodyCss}">
              <span class="skin-card__comb" style="background: ${combCss}"></span>
              <span class="skin-card__eyes"><i></i><i></i></span>
              <span class="skin-card__beak" style="border-top-color: ${beakCss}"></span>
            </div>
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
        this.engine?.selectOrUnlockSkin(skin.id);
      });

      this.rosterGrid.appendChild(card);
    }
  }
}
