import type { Direction } from '../game/types';

export interface InputCallbacks {
  onMove: (dir: Direction) => void;
  onCrouchChange: (crouching: boolean) => void;
  onPauseToggle: () => void;
  onQuickRestart: () => void;
  onAnyUserGesture: () => void;
}

const SWIPE_THRESHOLD_PX = 24;

/**
 * Unified PC keyboard + mobile tap/swipe + hold-to-crouch + optional D-Pad
 * input controller with zero accidental scroll interference.
 */
export class InputManager {
  private readonly targetEl: HTMLElement;
  private readonly callbacks: InputCallbacks;

  private activePointerId: number | null = null;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private swipeConsumed = false;
  private heldMoveKey: string | null = null;
  private enabled = true;

  constructor(targetEl: HTMLElement, callbacks: InputCallbacks) {
    this.targetEl = targetEl;
    this.callbacks = callbacks;

    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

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
      this.activePointerId = null;
      this.heldMoveKey = null;
      this.callbacks.onCrouchChange(false);
    }
  }

  public triggerDirection(dir: Direction): void {
    this.callbacks.onAnyUserGesture();
    if (!this.enabled) return;
    this.callbacks.onMove(dir);
  }

  public destroy(): void {
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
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

  private handleKeyDown = (e: KeyboardEvent): void => {
    this.callbacks.onAnyUserGesture();

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.callbacks.onPauseToggle();
      return;
    }

    if (e.code === 'KeyR') {
      this.callbacks.onQuickRestart();
      return;
    }

    const dir = InputManager.mapKeyToDirection(e.code);
    if (!dir) return;

    e.preventDefault();
    if (!this.enabled) return;

    // Pressing Space/WASD/Arrows starts crouch anticipation on press & hops crisply on keyup,
    // OR repeats cleanly if held for rapid navigation
    if (e.repeat) return;

    this.heldMoveKey = e.code;
    this.callbacks.onCrouchChange(true);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const dir = InputManager.mapKeyToDirection(e.code);
    if (!dir) return;

    if (this.heldMoveKey === e.code) {
      this.heldMoveKey = null;
      this.callbacks.onCrouchChange(false);
    }

    if (!this.enabled) return;
    this.callbacks.onMove(dir);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    // Ignore clicks on UI buttons or modals
    const target = e.target as HTMLElement | null;
    if (target && target.closest('button, input, .panel, .dpad')) {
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
      // Crisp Tap anywhere on canvas = Hop Forward!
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
