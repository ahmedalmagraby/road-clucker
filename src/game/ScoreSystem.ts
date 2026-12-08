import { MAX_COMBO_MULTIPLIER, NEAR_MISS_COMBO_DURATION } from './constants';

export class ScoreSystem {
  public farthestRow = 0;
  public bonusPoints = 0;
  public runCorn = 0;
  public runNearMisses = 0;
  public comboMultiplier = 1;
  public comboTimer = 0;
  public runBestCombo = 1;
  public highScore: number;
  public isNewBest = false;

  constructor(initialHighScore: number) {
    this.highScore = initialHighScore;
  }

  public get score(): number {
    return this.farthestRow + this.bonusPoints;
  }

  public get comboNormalized(): number {
    if (this.comboMultiplier <= 1 || this.comboTimer <= 0) return 0;
    return Math.max(0, Math.min(1, this.comboTimer / NEAR_MISS_COMBO_DURATION));
  }

  public reset(currentHighScore: number): void {
    this.farthestRow = 0;
    this.bonusPoints = 0;
    this.runCorn = 0;
    this.runNearMisses = 0;
    this.comboMultiplier = 1;
    this.comboTimer = 0;
    this.runBestCombo = 1;
    this.highScore = currentHighScore;
    this.isNewBest = false;
  }

  public registerRow(row: number): boolean {
    if (row > this.farthestRow) {
      this.farthestRow = row;
      this.checkHighScore();
      return true;
    }
    return false;
  }

  /**
   * Awards balanced Close Call bonuses (+1 to +4 based on streak) so skill
   * dodges feel rewarding without wildly inflating score past actual progress.
   */
  public registerNearMiss(count = 1): { multiplier: number; bonusAwarded: number } {
    let totalBonus = 0;
    for (let i = 0; i < count; i++) {
      this.runNearMisses++;
      this.comboMultiplier = Math.min(
        MAX_COMBO_MULTIPLIER,
        this.comboMultiplier + 1,
      );
      this.comboTimer = NEAR_MISS_COMBO_DURATION;
      if (this.comboMultiplier > this.runBestCombo) {
        this.runBestCombo = this.comboMultiplier;
      }
      const award = Math.min(4, Math.ceil(this.comboMultiplier * 0.5));
      this.bonusPoints += award;
      totalBonus += award;
    }
    this.checkHighScore();
    return { multiplier: this.comboMultiplier, bonusAwarded: totalBonus };
  }

  public registerCorn(amount = 1): void {
    this.runCorn += amount;
  }

  public update(dt: number): void {
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.comboTimer = 0;
        this.comboMultiplier = 1;
      }
    }
  }

  private checkHighScore(): void {
    if (this.score > this.highScore) {
      this.highScore = this.score;
      this.isNewBest = true;
    }
  }
}
