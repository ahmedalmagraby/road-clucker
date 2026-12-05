/**
 * Mobile haptic feedback wrapper with graceful no-op fallback on PC/unsupported devices.
 */
export class Haptics {
  public enabled = true;

  public hop(): void {
    this.pulse(10);
  }

  public corn(): void {
    this.pulse([12, 24, 14]);
  }

  public nearMiss(): void {
    this.pulse([18, 28, 22]);
  }

  public powerUp(): void {
    this.pulse([20, 25, 35]);
  }

  public crash(): void {
    this.pulse([55, 30, 85]);
  }

  private pulse(pattern: number | number[]): void {
    if (!this.enabled) return;
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch {
        // Ignore restricted vibration calls
      }
    }
  }
}
