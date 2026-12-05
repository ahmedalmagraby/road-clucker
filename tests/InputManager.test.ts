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

  it('emits crouch on keydown and move on keyup', () => {
    const el = document.createElement('div');
    const onMove = vi.fn();
    const onCrouchChange = vi.fn();
    const mgr = new InputManager(el, {
      onMove,
      onCrouchChange,
      onPauseToggle: vi.fn(),
      onQuickRestart: vi.fn(),
      onAnyUserGesture: vi.fn(),
    });

    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
    expect(onCrouchChange).toHaveBeenCalledWith(true);
    expect(onMove).not.toHaveBeenCalled();

    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
    expect(onCrouchChange).toHaveBeenCalledWith(false);
    expect(onMove).toHaveBeenCalledWith('up');

    mgr.destroy();
  });
});
