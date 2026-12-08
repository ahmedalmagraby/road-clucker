import { describe, expect, it, vi } from 'vitest';
import { InputManager } from '../src/engine/InputManager';

describe('InputManager', () => {
  it('maps WASD, Arrow keys, and Space to movement directions', () => {
    expect(InputManager.mapKeyToDirection('ArrowUp')).toBe('up');
    expect(InputManager.mapKeyToDirection('KeyW')).toBe('up');
    expect(InputManager.mapKeyToDirection('Space')).toBe('up');
    expect(InputManager.mapKeyToDirection('ArrowDown')).toBe('down');
    expect(InputManager.mapKeyToDirection('KeyS')).toBe('down');
    expect(InputManager.mapKeyToDirection('ArrowLeft')).toBe('left');
    expect(InputManager.mapKeyToDirection('KeyA')).toBe('left');
    expect(InputManager.mapKeyToDirection('ArrowRight')).toBe('right');
    expect(InputManager.mapKeyToDirection('KeyD')).toBe('right');
    expect(InputManager.mapKeyToDirection('KeyX')).toBeNull();
  });

  it('classifies swipe vectors respecting dead-zone threshold', () => {
    expect(InputManager.classifySwipe(8, 12)).toBeNull();
    expect(InputManager.classifySwipe(40, 5)).toBe('right');
    expect(InputManager.classifySwipe(-45, 10)).toBe('left');
    expect(InputManager.classifySwipe(6, -38)).toBe('up');
    expect(InputManager.classifySwipe(-8, 52)).toBe('down');
  });

  it('fires keyboard movement immediately on keydown (zero keyup lag) and crouches on Shift', () => {
    const el = document.createElement('div');
    const onMove = vi.fn();
    const onCrouchChange = vi.fn();
    const onEscape = vi.fn();
    const mgr = new InputManager(el, {
      onMove,
      onCrouchChange,
      onEscape,
      onPauseToggle: vi.fn(),
      onQuickRestart: vi.fn(),
      onAnyUserGesture: vi.fn(),
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowUp' }));
    expect(onMove).toHaveBeenCalledTimes(1);
    expect(onMove).toHaveBeenCalledWith('up');

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
    expect(onCrouchChange).toHaveBeenCalledWith(true);

    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
    expect(onCrouchChange).toHaveBeenCalledWith(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    expect(onEscape).toHaveBeenCalledTimes(1);

    mgr.destroy();
  });

  it('routes Space to onQuickRestart when directional input is disabled (e.g. Game Over)', () => {
    const el = document.createElement('div');
    const onMove = vi.fn();
    const onQuickRestart = vi.fn();
    const mgr = new InputManager(el, {
      onMove,
      onCrouchChange: vi.fn(),
      onEscape: vi.fn(),
      onPauseToggle: vi.fn(),
      onQuickRestart,
      onAnyUserGesture: vi.fn(),
    });

    mgr.setEnabled(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(onMove).not.toHaveBeenCalled();
    expect(onQuickRestart).toHaveBeenCalledTimes(1);

    mgr.destroy();
  });
});
