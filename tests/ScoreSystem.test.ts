import { describe, expect, it } from 'vitest';
import { MAX_COMBO_MULTIPLIER, NEAR_MISS_COMBO_DURATION } from '../src/game/constants';
import { ScoreSystem } from '../src/game/ScoreSystem';

describe('ScoreSystem', () => {
  it('only increments distance score on new farthest rows', () => {
    const score = new ScoreSystem(5);
    expect(score.registerRow(1)).toBe(true);
    expect(score.registerRow(3)).toBe(true);
    expect(score.registerRow(2)).toBe(false);
    expect(score.score).toBe(3);
    expect(score.isNewBest).toBe(false);

    score.registerRow(6);
    expect(score.highScore).toBe(6);
    expect(score.isNewBest).toBe(true);
  });

  it('escalates near-miss combo multiplier up to cap and expires cleanly', () => {
    const score = new ScoreSystem(0);
    for (let i = 0; i < 12; i++) {
      score.registerNearMiss(1);
    }
    expect(score.comboMultiplier).toBe(MAX_COMBO_MULTIPLIER);
    expect(score.runBestCombo).toBe(MAX_COMBO_MULTIPLIER);
    expect(score.bonusPoints).toBeGreaterThan(0);

    score.update(NEAR_MISS_COMBO_DURATION + 0.1);
    expect(score.comboMultiplier).toBe(1);
    expect(score.comboNormalized).toBe(0);
  });

  it('resets run metrics while keeping updated high score', () => {
    const score = new ScoreSystem(10);
    score.registerRow(24);
    score.registerCorn(7);
    score.registerNearMiss(2);

    score.reset(score.highScore);
    expect(score.score).toBe(0);
    expect(score.runCorn).toBe(0);
    expect(score.runNearMisses).toBe(0);
    expect(score.highScore).toBeGreaterThanOrEqual(24);
    expect(score.isNewBest).toBe(false);
  });
});
