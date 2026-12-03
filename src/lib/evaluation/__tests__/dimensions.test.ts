import { describe, it, expect } from 'vitest';
import {
  DIMENSION_NAMES,
  dimensionLabel,
  isDimensionName,
  weightedOverallScore,
} from '@/lib/evaluation/dimensions';

const scores = {
  technical_accuracy: 5,
  structure: 3,
  relevance: 4,
  communication: 2,
  confidence: 1,
};

describe('dimensions', () => {
  it('exposes the five canonical dimensions', () => {
    expect(DIMENSION_NAMES).toEqual([
      'technical_accuracy',
      'structure',
      'relevance',
      'communication',
      'confidence',
    ]);
    expect(DIMENSION_NAMES.every(isDimensionName)).toBe(true);
    expect(isDimensionName('charisma')).toBe(false);
    expect(dimensionLabel('technical_accuracy')).toBe('Technical accuracy');
  });

  it('computes the technical weighted mean', () => {
    // 5*.30 + 3*.20 + 4*.20 + 2*.20 + 1*.10 = 3.4
    expect(weightedOverallScore(scores, 'technical')).toBe(3.4);
  });

  it('shifts weights for behavioral interviews', () => {
    // Behavioral emphasizes communication and confidence over technical accuracy.
    const behavioral = weightedOverallScore(scores, 'behavioral');
    expect(behavioral).not.toBe(weightedOverallScore(scores, 'technical'));
    expect(behavioral).toBeGreaterThan(0);
    expect(behavioral).toBeLessThanOrEqual(5);
  });

  it('defaults missing dimensions to a neutral score', () => {
    expect(weightedOverallScore({}, 'technical')).toBeGreaterThanOrEqual(1);
    expect(weightedOverallScore({}, 'technical')).toBeLessThanOrEqual(5);
  });
});
