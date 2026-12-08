import type { Direction } from '../game/types';

export interface InputCallbacks {
  onMove: (dir: Direction) => void;
  onCrouchChange: (crouching: boolean) => void;
  onEscape: () => void;
  onPauseToggle: () => void;
  onQuickRestart: () => void;
  onAnyUserGesture: () => void;
}

const SWIPE_THRESHOLD_PX = 24;
const KEY_HOLD_REPEAT_MS = 185;

/**
 * Ultra-responsive PC keyboard + mobile tap/swipe/hold-to-crouch input manager:
 * - Keyboard movement fires IMMEDIATELY on `keydown` (zero keyup latency!)
 *   with crisp timed hold-repeat and clean rollover handling.
 * - Optional keyboard crouch anticipation on Shift / C.
 * - Mobile touch supports press-and-hold crouch -> release-to-hop + instant 4-way swipe.
 * - Resets all active inputs cleanly on disable, pause, or window blur.
 */
export class InputManager {
  private readonly targetEl: HTMLElement;
  private readonly callbacks: InputCallbacks;

  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private swipeConsumed = false;
  private activeKeyDir: Direction | null = null;
  private activeKeyCode: string | null = null;
  private repeatTimerId: number | null = null;
  private enabled = true;

  constructor(targetEl: HTMLElement, callbacks: InputCallbacks) {
    this.targetEl = targetEl;
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    this.targetEl.addEventListener('pointerdown', this.handlePointerDown, {
      passive: false,
    });
    window.addEventListener('pointermove', this.handlePointerMove, {
      passive: false,
    });
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerCancel);
  }

  public setEnabled(value: boolean): void {
    this.enabled = value;
    if (!value) {
      this.clearAllState();
    }
  }

  public clearAllState(): void {
    this.activePointerId = null;
    this.swipeConsumed = false;
    this.activeKeyDir = null;
    this.activeKeyCode = null;
    this.stopKeyRepeat();
    this.callbacks.onCrouchChange(false);
  }

  public triggerDirection(dir: Direction): void {
    this.callbacks.onAnyUserGesture();
    if (!this.enabled) return;
    this.callbacks.onMove(dir);
  }

  public destroy(): void {
    this.stopKeyRepeat();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    this.targetEl.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerCancel);
  }

  public static mapKeyToDirection(code: string): Direction | null {
    switch (code) {
      case 'ArrowUp':
      case 'KeyW':
      case 'Space':
        return 'up';
      case 'ArrowDown':
      case 'KeyS':
        return 'down';
      case 'ArrowLeft':
      case 'KeyA':
        return 'left';
      case 'ArrowRight':
      case 'KeyD':
        return 'right';
      default:
        return null;
    }
  }

  public static classifySwipe(dx: number, dy: number): Direction | null {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < SWIPE_THRESHOLD_PX) return null;
    if (absX > absY) {
      return dx > 0 ? 'right' : 'left';
    }
    return dy > 0 ? 'down' : 'up';
  }

  private startKeyRepeat(): void {
    this.stopKeyRepeat();
    this.repeatTimerId = window.setInterval(() => {
      if (!this.enabled || !this.activeKeyDir) {
        this.stopKeyRepeat();
        return;
      }
      this.callbacks.onMove(this.activeKeyDir);
    }, KEY_HOLD_REPEAT_MS);
  }

  private stopKeyRepeat(): void {
    if (this.repeatTimerId !== null) {
      window.clearInterval(this.repeatTimerId);
      this.repeatTimerId = null;
    }
  }

  private handleWindowBlur = (): void => {
    this.clearAllState();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onAnyUserGesture();

    if (e.code === 'Escape') {
      e.preventDefault();
      this.callbacks.onEscape();
      return;
    }

    if (e.code === 'KeyP') {
      e.preventDefault();
      this.callbacks.onPauseToggle();
      return;
    }

    if (e.code === 'KeyR') {
      if (!e.repeat) {
        this.callbacks.onQuickRestart();
      }
      return;
    }

    // Optional keyboard crouch anticipation (Shift / C)
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') {
      if (this.enabled && !e.repeat) {
        this.callbacks.onCrouchChange(true);
      }
      return;
    }

    const dir = InputManager.mapKeyToDirection(e.code);
    if (!dir) return;

    e.preventDefault();
    if (e.repeat) return;

    // Allow Spacebar quick-retry even if Game Over temporarily disables directional movement
    if (e.code === 'Space' && !this.enabled) {
      this.callbacks.onQuickRestart();
      return;
    }

    if (!this.enabled) return;

    // Instant hop on keydown (zero keyup lag!) + timed hold repeat
    this.activeKeyCode = e.code;
    this.activeKeyDir = dir;
    this.callbacks.onCrouchChange(false);
    this.callbacks.onMove(dir);
    this.startKeyRepeat();
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyC') {
      this.callbacks.onCrouchChange(false);
      return;
    }

    if (this.activeKeyCode === e.code) {
      this.activeKeyCode = null;
      this.activeKeyDir = null;
      this.stopKeyRepeat();
    }
  };

  private handlePointerDown = (e: PointerEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, input, .panel, .dpad, .overlay--modal, .overlay--sheet')) {
      return;
    }

    this.callbacks.onAnyUserGesture();
    if (!this.enabled) return;
    if (this.activePointerId !== null) return;

    e.preventDefault();
    this.activePointerId = e.pointerId;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.swipeConsumed = false;
    this.callbacks.onCrouchChange(true);
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId || this.swipeConsumed) return;
    const dx = e.clientX - this.pointerStartX;
    const dy = e.clientY - this.pointerStartY;
    const swipeDir = InputManager.classifySwipe(dx, dy);
    if (swipeDir) {
      this.swipeConsumed = true;
      this.callbacks.onCrouchChange(false);
      this.callbacks.onMove(swipeDir);
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    this.callbacks.onCrouchChange(false);

    if (!this.enabled) return;
    if (!this.swipeConsumed) {
      this.callbacks.onMove('up');
    }
    this.swipeConsumed = false;
  };

  private handlePointerCancel = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    this.swipeConsumed = false;
    this.callbacks.onCrouchChange(false);
  };
}
