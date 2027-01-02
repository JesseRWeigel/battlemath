import {
  reducer,
  initialState,
  TYPES,
  randomNumberGenerator,
  calculatePoints,
  calculateStars,
  getAdaptiveDifficulty,
  getStreakMilestone,
  computeAnswer,
  generateChoices,
  AppState,
  ActionType,
} from './AppReducer';
import { LEVELS } from './levels';

// Helper to create a state with overrides
const makeState = (overrides: Partial<AppState> = {}): AppState => ({
  ...initialState,
  ...overrides,
});

describe('computeAnswer', () => {
  it.each([
    [7, '+', 3, 10],
    [7, '-', 3, 4],
    [7, '*', 3, 21],
    [7, '/', 2, 3.5],
  ])('calculates %s %s %s', (val1, operator, val2, expected) => {
    expect(computeAnswer(val1, operator, val2)).toBe(expected);
  });

  it.each([
    [-7, '+', 3, -4],
    [-7, '-', -3, -4],
    [-7, '*', -3, 21],
    [-7, '/', 2, -3.5],
  ])(
    'calculates negative operands: %s %s %s',
    (val1, operator, val2, expected) => {
      expect(computeAnswer(val1, operator, val2)).toBe(expected);
    },
  );

  it('rounds decimal results to two places', () => {
    expect(computeAnswer(2, '/', 3)).toBe(0.67);
    expect(computeAnswer(1.234, '+', 2.345)).toBe(3.58);
  });

  it('rejects division by zero', () => {
    expect(() => computeAnswer(5, '/', 0)).toThrow(/division by zero/i);
  });

  it('rejects an unsupported operator', () => {
    expect(() => computeAnswer(5, '^', 2)).toThrow(/unsupported operator/i);
  });
});

describe('randomNumberGenerator', () => {
  it('generates whole numbers within range', () => {
    for (let i = 0; i < 50; i++) {
      const result = randomNumberGenerator(1, 9, 'wholeNumber');
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(9);
      expect(Number.isInteger(result)).toBe(true);
    }
  });

  it('generates decimal numbers within range', () => {
    for (let i = 0; i < 50; i++) {
      const result = randomNumberGenerator(1, 9, 'decimal');
      expect(result).toBeGreaterThanOrEqual(1);
      expect(result).toBeLessThanOrEqual(9);
      // Should have at most 2 decimal places
      const decimalPlaces = (result.toString().split('.')[1] || '').length;
      expect(decimalPlaces).toBeLessThanOrEqual(2);
    }
  });

  it('respects min/max for medium difficulty range', () => {
    for (let i = 0; i < 50; i++) {
      const result = randomNumberGenerator(10, 99, 'wholeNumber');
      expect(result).toBeGreaterThanOrEqual(10);
      expect(result).toBeLessThanOrEqual(99);
    }
  });

  it('respects min/max for hard difficulty range', () => {
    for (let i = 0; i < 50; i++) {
      const result = randomNumberGenerator(100, 999, 'wholeNumber');
      expect(result).toBeGreaterThanOrEqual(100);
      expect(result).toBeLessThanOrEqual(999);
    }
  });
});

describe('decimal difficulty ranges', () => {
  it.each([
    ['easy', 1, 9],
    ['medium', 10, 99],
    ['hard', 100, 999],
  ] as const)(
    'keeps %s operands within their difficulty range',
    (difficulty, min, max) => {
      const random = vi.spyOn(Math, 'random');
      try {
        for (const modeType of ['decimal', 'decimals'] as const) {
          for (const mode of [
            'addition',
            'subtraction',
            'multiplication',
            'division',
          ] as const) {
            for (const draw of [0, 0.01, 0.25, 0.99]) {
              random.mockReturnValue(draw);
              const start = makeState({ difficulty, mode, modeType });
              const state = reducer(start, {
                type: TYPES.SET_MODE,
                payload: mode,
              });
              expect(state.val1).toBeGreaterThanOrEqual(min);
              expect(state.val1).toBeLessThanOrEqual(max);
              expect(state.val2).toBeGreaterThanOrEqual(min);
              expect(state.val2).toBeLessThanOrEqual(max);
              if (mode === 'subtraction') {
                expect(state.val2).toBeLessThanOrEqual(state.val1);
              }
              const answer = computeAnswer(
                state.val1,
                state.operator,
                state.val2,
              );
              expect(Number.isFinite(answer)).toBe(true);
            }
          }
        }
      } finally {
        random.mockRestore();
      }
    },
  );
});

describe('getAdaptiveDifficulty', () => {
  it('returns medium when 3 correct on easy', () => {
    expect(getAdaptiveDifficulty('easy', [true, true, true])).toBe('medium');
  });

  it('returns hard when 3 correct on medium', () => {
    expect(getAdaptiveDifficulty('medium', [true, true, true])).toBe('hard');
  });

  it('returns null when 3 correct already on hard', () => {
    expect(getAdaptiveDifficulty('hard', [true, true, true])).toBeNull();
  });

  it('returns medium when 2 wrong on hard', () => {
    expect(getAdaptiveDifficulty('hard', [false, false])).toBe('medium');
  });

  it('returns easy when 2 wrong on medium', () => {
    expect(getAdaptiveDifficulty('medium', [false, false])).toBe('easy');
  });

  it('returns null when 2 wrong already on easy', () => {
    expect(getAdaptiveDifficulty('easy', [false, false])).toBeNull();
  });

  it('returns null for mixed results', () => {
    expect(getAdaptiveDifficulty('easy', [true, false, true])).toBeNull();
    expect(getAdaptiveDifficulty('medium', [false, true, false])).toBeNull();
    expect(getAdaptiveDifficulty('hard', [true, false])).toBeNull();
  });

  it('returns null when fewer than 2 results', () => {
    expect(getAdaptiveDifficulty('easy', [])).toBeNull();
    expect(getAdaptiveDifficulty('easy', [true])).toBeNull();
  });

  it('only looks at last 3 for increase and last 2 for decrease', () => {
    // Last 3 are correct even though earlier ones are wrong
    expect(
      getAdaptiveDifficulty('easy', [false, false, true, true, true]),
    ).toBe('medium');
    // Last 2 are wrong even though earlier ones are correct
    expect(
      getAdaptiveDifficulty('hard', [true, true, true, false, false]),
    ).toBe('medium');
  });
});

describe('reducer', () => {
  describe('RESTORE_STATE', () => {
    it('restores a saved state and sets isStoredState to true', () => {
      const savedState = makeState({
        numOfEnemies: 5,
        val1: 42,
        val2: 7,
        answer: '49',
        mode: 'multiplication',
        operator: '*',
        difficulty: 'hard',
        isStoredState: false,
      });

      const result = reducer(initialState, {
        type: TYPES.RESTORE_STATE,
        payload: savedState,
      });

      expect(result.numOfEnemies).toBe(5);
      expect(result.val1).toBe(42);
      expect(result.val2).toBe(7);
      expect(result.mode).toBe('multiplication');
      expect(result.isStoredState).toBe(true);
    });
  });

  describe('SET_ANSWER', () => {
    it('updates the answer field', () => {
      const state = makeState();
      const result = reducer(state, {
        type: TYPES.SET_ANSWER,
        payload: '42',
      });

      expect(result.answer).toBe('42');
    });

    it('sets isStoredState to false', () => {
      const state = makeState({ isStoredState: true });
      const result = reducer(state, {
        type: TYPES.SET_ANSWER,
        payload: '5',
      });

      expect(result.isStoredState).toBe(false);
    });
  });

  describe('SET_MODE', () => {
    it('changes operator to subtraction', () => {
      const state = makeState();
      const result = reducer(state, {
        type: TYPES.SET_MODE,
        payload: 'subtraction',
      });

      expect(result.mode).toBe('subtraction');
      expect(result.operator).toBe('-');
    });

    it('changes operator to multiplication', () => {
      const state = makeState();
      const result = reducer(state, {
        type: TYPES.SET_MODE,
        payload: 'multiplication',
      });

      expect(result.mode).toBe('multiplication');
      expect(result.operator).toBe('*');
    });

    it('changes operator to division', () => {
      const state = makeState();
      const result = reducer(state, {
        type: TYPES.SET_MODE,
        payload: 'division',
      });

      expect(result.mode).toBe('division');
      expect(result.operator).toBe('/');
    });

    it('generates new val1 and val2', () => {
      const state = makeState({ val1: 0, val2: 0 });
      const result = reducer(state, {
        type: TYPES.SET_MODE,
        payload: 'addition',
      });

      // New problem values should be generated (may still be 0 in rare cases,
      // but at least the fields exist)
      expect(result).toHaveProperty('val1');
      expect(result).toHaveProperty('val2');
      expect(typeof result.val1).toBe('number');
      expect(typeof result.val2).toBe('number');
    });
  });

  describe('SET_DIFFICULTY', () => {
    it('changes difficulty to medium and generates appropriate numbers', () => {
      const state = makeState({ difficulty: 'easy' });
      const result = reducer(state, {
        type: TYPES.SET_DIFFICULTY,
        payload: 'medium',
      });

      expect(result.difficulty).toBe('medium');
      expect(result.val1).toBeGreaterThanOrEqual(10);
      expect(result.val1).toBeLessThanOrEqual(99);
    });

    it('changes difficulty to hard and generates appropriate numbers', () => {
      const state = makeState({ difficulty: 'easy' });
      const result = reducer(state, {
        type: TYPES.SET_DIFFICULTY,
        payload: 'hard',
      });

      expect(result.difficulty).toBe('hard');
      expect(result.val1).toBeGreaterThanOrEqual(100);
      expect(result.val1).toBeLessThanOrEqual(999);
    });

    it('changes difficulty to easy and generates appropriate numbers', () => {
      const state = makeState({ difficulty: 'hard' });
      const result = reducer(state, {
        type: TYPES.SET_DIFFICULTY,
        payload: 'easy',
      });

      expect(result.difficulty).toBe('easy');
      expect(result.val1).toBeGreaterThanOrEqual(1);
      expect(result.val1).toBeLessThanOrEqual(9);
    });
  });

  describe('SET_MODE_TYPES', () => {
    it('changes mode type to decimals', () => {
      const state = makeState({ modeType: 'wholeNumber' });
      const result = reducer(state, {
        type: TYPES.SET_MODE_TYPES,
        payload: 'decimals',
      });

      expect(result.modeType).toBe('decimals');
    });

    it('changes mode type to wholeNumber', () => {
      const state = makeState({ modeType: 'decimals' });
      const result = reducer(state, {
        type: TYPES.SET_MODE_TYPES,
        payload: 'wholeNumber',
      });

      expect(result.modeType).toBe('wholeNumber');
      expect(Number.isInteger(result.val1)).toBe(true);
      expect(Number.isInteger(result.val2)).toBe(true);
    });

    it('changes mode type to negative', () => {
      const state = makeState({ modeType: 'wholeNumber' });
      const result = reducer(state, {
        type: TYPES.SET_MODE_TYPES,
        payload: 'negative',
      });

      expect(result.modeType).toBe('negative');
    });

    it('generates at least one negative value in negative mode', () => {
      let sawNegative = false;
      for (let i = 0; i < 50; i++) {
        const state = makeState({ modeType: 'negative' });
        const result = reducer(state, { type: TYPES.NEW_PROBLEM });
        if (result.val1 < 0 || result.val2 < 0) {
          sawNegative = true;
          break;
        }
      }
      expect(sawNegative).toBe(true);
    });

    it('negative mode produces integers (not decimals)', () => {
      for (let i = 0; i < 20; i++) {
        const state = makeState({ modeType: 'negative' });
        const result = reducer(state, { type: TYPES.NEW_PROBLEM });
        expect(Number.isInteger(result.val1)).toBe(true);
        expect(Number.isInteger(result.val2)).toBe(true);
      }
    });
  });

  describe('ADD_ENEMY', () => {
    it('increments numOfEnemies by 1', () => {
      const state = makeState({ numOfEnemies: 3 });
      const result = reducer(state, { type: TYPES.ADD_ENEMY });

      expect(result.numOfEnemies).toBe(4);
    });

    it('updates previousNumOfEnemies to the old numOfEnemies', () => {
      const state = makeState({ numOfEnemies: 3, previousNumOfEnemies: 2 });
      const result = reducer(state, { type: TYPES.ADD_ENEMY });

      expect(result.previousNumOfEnemies).toBe(3);
      expect(result.numOfEnemies).toBe(4);
    });

    it('does not exceed 6 enemies', () => {
      const state = makeState({ numOfEnemies: 6 });
      const result = reducer(state, { type: TYPES.ADD_ENEMY });

      expect(result.numOfEnemies).toBe(6);
    });
  });

  describe('REMOVE_ENEMY', () => {
    it('decrements numOfEnemies by 1', () => {
      const state = makeState({ numOfEnemies: 3 });
      const result = reducer(state, { type: TYPES.REMOVE_ENEMY });

      expect(result.numOfEnemies).toBe(2);
    });

    it('updates previousNumOfEnemies to the old numOfEnemies', () => {
      const state = makeState({ numOfEnemies: 3, previousNumOfEnemies: 2 });
      const result = reducer(state, { type: TYPES.REMOVE_ENEMY });

      expect(result.previousNumOfEnemies).toBe(3);
    });

    it('sets won to true when numOfEnemies reaches 0', () => {
      const state = makeState({ numOfEnemies: 1 });
      const result = reducer(state, { type: TYPES.REMOVE_ENEMY });

      expect(result.numOfEnemies).toBe(0);
      expect(result.won).toBe(true);
    });

    it('does not set won when enemies remain', () => {
      const state = makeState({ numOfEnemies: 2 });
      const result = reducer(state, { type: TYPES.REMOVE_ENEMY });

      expect(result.won).toBe(false);
    });
  });

  describe('NEW_PROBLEM', () => {
    it('generates new val1 and val2 and clears answer', () => {
      const state = makeState({ val1: 5, val2: 3, answer: '8' });
      const result = reducer(state, { type: TYPES.NEW_PROBLEM });

      expect(result.answer).toBe('');
      expect(typeof result.val1).toBe('number');
      expect(typeof result.val2).toBe('number');
    });

    it('preserves other state properties', () => {
      const state = makeState({
        numOfEnemies: 4,
        mode: 'subtraction',
        operator: '-',
        difficulty: 'medium',
        val1: 50,
        val2: 30,
      });
      const result = reducer(state, { type: TYPES.NEW_PROBLEM });

      expect(result.numOfEnemies).toBe(4);
      expect(result.mode).toBe('subtraction');
      expect(result.operator).toBe('-');
      expect(result.difficulty).toBe('medium');
    });
  });

  describe('CHECK_ANSWER', () => {
    it('routes answer evaluation through the deterministic helper without eval', () => {
      const evalSpy = vi.spyOn(globalThis, 'eval').mockReturnValue(999);
      let result: AppState;
      try {
        result = reducer(
          makeState({
            val1: 2,
            val2: 3,
            operator: '+',
            mode: 'addition',
            answer: '5',
            numOfEnemies: 3,
          }),
          { type: TYPES.CHECK_ANSWER },
        );
        expect(evalSpy).not.toHaveBeenCalled();
      } finally {
        evalSpy.mockRestore();
      }

      expect(result!.numOfEnemies).toBe(2);
    });

    it('removes an enemy when the answer is correct (addition)', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '7',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(2);
      expect(result.answer).toBe('');
    });

    it('adds an enemy when the answer is wrong 3 times', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        attempts: 2,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(4);
      expect(result.answer).toBe('');
    });

    it('handles subtraction correctly', () => {
      const state = makeState({
        val1: 9,
        val2: 4,
        operator: '-',
        mode: 'subtraction',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(2);
    });

    it('handles multiplication correctly', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '*',
        mode: 'multiplication',
        answer: '12',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(2);
    });

    it('handles division correctly', () => {
      const state = makeState({
        val1: 8,
        val2: 4,
        operator: '/',
        mode: 'division',
        answer: '2',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(2);
    });

    it('sets won to true when last enemy is defeated', () => {
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 1,
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(0);
      expect(result.won).toBe(true);
    });

    it('pushes to recentResults on correct answer', () => {
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        recentResults: [false],
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.recentResults).toEqual([false, true]);
    });

    it('pushes to recentResults on wrong answer', () => {
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        recentResults: [true],
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.recentResults).toEqual([true, false]);
    });

    it('keeps recentResults to max 5 entries', () => {
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        recentResults: [true, false, true, false, true],
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.recentResults.length).toBe(5);
      expect(result.recentResults[4]).toBe(true);
    });

    it('auto-adjusts difficulty up after 3 correct with adaptive on', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        difficulty: 'easy',
        recentResults: [true, true],
        adaptiveDifficulty: true,
        questionStartTime: startTime,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.difficulty).toBe('medium');
      expect(result.adaptiveMessage).toBe("Great job! Here's a harder one!");
      vi.restoreAllMocks();
    });

    it('auto-adjusts difficulty down after 2 wrong with adaptive on', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        difficulty: 'hard',
        recentResults: [false],
        adaptiveDifficulty: true,
        questionStartTime: startTime,
        attempts: 2,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.difficulty).toBe('medium');
      expect(result.adaptiveMessage).toBe("Let's practice with easier ones!");
      vi.restoreAllMocks();
    });

    it('does not auto-adjust when adaptive is off', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        difficulty: 'easy',
        recentResults: [true, true],
        adaptiveDifficulty: false,
        questionStartTime: startTime,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.difficulty).toBe('easy');
      expect(result.adaptiveMessage).toBeNull();
      vi.restoreAllMocks();
    });

    it('wrong attempt 1: increments attempts/hintLevel, enemy count unchanged', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        attempts: 0,
        hintLevel: 0,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(3);
      expect(result.attempts).toBe(1);
      expect(result.hintLevel).toBe(1);
      expect(result.answer).toBe('');
    });

    it('wrong attempt 2: increments attempts/hintLevel, enemy count unchanged', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        attempts: 1,
        hintLevel: 1,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(3);
      expect(result.attempts).toBe(2);
      expect(result.hintLevel).toBe(2);
      expect(result.answer).toBe('');
    });

    it('wrong attempt 3: adds enemy, reveals answer, generates new problem', () => {
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        attempts: 2,
        hintLevel: 2,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(4);
      expect(result.attempts).toBe(0);
      expect(result.missedEquation).toEqual({
        val1: 3,
        val2: 4,
        operator: '+',
        answer: 7,
      });
      expect(result.hintLevel).toBe(3);
    });

    it('correct on attempt 2: removes enemy, awards 50% points', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 3,
        val2: 4,
        operator: '+',
        mode: 'addition',
        answer: '7',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        attempts: 1,
        hintLevel: 1,
        questionStartTime: startTime,
        score: 0,
        bestScore: 0,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });

      expect(result.numOfEnemies).toBe(2);
      expect(result.attempts).toBe(0);
      expect(result.hintLevel).toBe(0);
      // 10 base points * 0.5 = 5
      expect(result.score).toBe(5);
      vi.restoreAllMocks();
    });
  });

  describe('RESTART', () => {
    it('resets to initial state but keeps mode, difficulty, and modeType', () => {
      const state = makeState({
        numOfEnemies: 1,
        answer: '42',
        won: true,
        mode: 'multiplication',
        operator: '*',
        difficulty: 'hard',
        modeType: 'wholeNumber',
      });
      const result = reducer(state, { type: TYPES.RESTART });

      expect(result.numOfEnemies).toBe(initialState.numOfEnemies);
      expect(result.answer).toBe('');
      expect(result.won).toBe(false);
      expect(result.mode).toBe('multiplication');
      expect(result.operator).toBe('*');
      expect(result.difficulty).toBe('hard');
      expect(result.modeType).toBe('wholeNumber');
    });

    it('generates new problem values', () => {
      const state = makeState();
      const result = reducer(state, { type: TYPES.RESTART });

      expect(typeof result.val1).toBe('number');
      expect(typeof result.val2).toBe('number');
    });

    it('preserves the correct operator for each mode on restart', () => {
      const modes = [
        { mode: 'addition' as const, op: '+' as const },
        { mode: 'subtraction' as const, op: '-' as const },
        { mode: 'multiplication' as const, op: '*' as const },
        { mode: 'division' as const, op: '/' as const },
      ];

      for (const { mode, op } of modes) {
        const state = makeState({ mode, operator: op });
        const result = reducer(state, { type: TYPES.RESTART });
        expect(result.operator).toBe(op);
      }
    });

    it('clears recentResults but preserves adaptiveDifficulty', () => {
      const state = makeState({
        recentResults: [true, false, true],
        adaptiveDifficulty: true,
      });
      const result = reducer(state, { type: TYPES.RESTART });

      expect(result.recentResults).toEqual([]);
      expect(result.adaptiveDifficulty).toBe(true);
    });

    it('preserves adaptiveDifficulty=false through restart', () => {
      const state = makeState({
        recentResults: [true, false],
        adaptiveDifficulty: false,
      });
      const result = reducer(state, { type: TYPES.RESTART });

      expect(result.recentResults).toEqual([]);
      expect(result.adaptiveDifficulty).toBe(false);
    });
  });

  describe('SET_ADAPTIVE', () => {
    it('toggles adaptiveDifficulty on', () => {
      const state = makeState({ adaptiveDifficulty: false });
      const result = reducer(state, {
        type: TYPES.SET_ADAPTIVE,
        payload: true,
      });
      expect(result.adaptiveDifficulty).toBe(true);
      expect(result.adaptiveMessage).toBeNull();
    });

    it('toggles adaptiveDifficulty off', () => {
      const state = makeState({ adaptiveDifficulty: true });
      const result = reducer(state, {
        type: TYPES.SET_ADAPTIVE,
        payload: false,
      });
      expect(result.adaptiveDifficulty).toBe(false);
      expect(result.adaptiveMessage).toBeNull();
    });
  });

  describe('START_TIMER', () => {
    it('sets questionStartTime to current time', () => {
      const now = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(now);
      const state = makeState({ questionStartTime: 0 });
      const result = reducer(state, { type: TYPES.START_TIMER });
      expect(result.questionStartTime).toBe(now);
      vi.restoreAllMocks();
    });
  });

  describe('CHECK_ANSWER with scoring', () => {
    it('awards 10 points for a correct answer under 5 seconds', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        questionStartTime: startTime,
        score: 0,
        bestScore: 0,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });
      expect(result.score).toBe(10);
      expect(result.lastPointsEarned).toBe(10);
      vi.restoreAllMocks();
    });

    it('awards 8 points for a correct answer under 10 seconds', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 7000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        questionStartTime: startTime,
        score: 0,
        bestScore: 0,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });
      expect(result.score).toBe(8);
      vi.restoreAllMocks();
    });

    it('awards 0 points for a wrong answer', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 2000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '999',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        questionStartTime: startTime,
        score: 5,
        bestScore: 5,
        attempts: 2,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });
      expect(result.score).toBe(5);
      expect(result.lastPointsEarned).toBe(0);
      vi.restoreAllMocks();
    });

    it('accumulates score across multiple correct answers', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        questionStartTime: startTime,
        score: 20,
        bestScore: 20,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });
      expect(result.score).toBe(30);
      vi.restoreAllMocks();
    });

    it('updates bestScore when score exceeds it', () => {
      const startTime = 1700000000000;
      vi.spyOn(Date, 'now').mockReturnValue(startTime + 3000);
      const state = makeState({
        val1: 2,
        val2: 3,
        operator: '+',
        mode: 'addition',
        answer: '5',
        numOfEnemies: 3,
        modeType: 'wholeNumber',
        questionStartTime: startTime,
        score: 50,
        bestScore: 55,
      });
      const result = reducer(state, { type: TYPES.CHECK_ANSWER });
      expect(result.score).toBe(60);
      expect(result.bestScore).toBe(60);
      vi.restoreAllMocks();
    });
  });

  describe('RESTART with scoring', () => {
    it('resets score to 0 but preserves bestScore', () => {
      const state = makeState({
        score: 42,
        bestScore: 58,
        won: true,
      });
      const result = reducer(state, { type: TYPES.RESTART });
      expect(result.score).toBe(0);
      expect(result.bestScore).toBe(58);
    });
  });

  describe('invalid action', () => {
    it('throws an error for unknown action types', () => {
      const state = makeState();
      expect(() => {
        reducer(state, { type: 999 as any });
      }).toThrow('Invalid action 999');
    });
  });
});

describe('calculatePoints', () => {
  it('returns 10 for under 5 seconds', () => {
    expect(calculatePoints(0)).toBe(10);
    expect(calculatePoints(2000)).toBe(10);
    expect(calculatePoints(4999)).toBe(10);
  });

  it('returns 8 for under 10 seconds', () => {
    expect(calculatePoints(5000)).toBe(8);
    expect(calculatePoints(9999)).toBe(8);
  });

  it('returns 6 for under 15 seconds', () => {
    expect(calculatePoints(10000)).toBe(6);
    expect(calculatePoints(14999)).toBe(6);
  });

  it('returns 4 for under 20 seconds', () => {
    expect(calculatePoints(15000)).toBe(4);
    expect(calculatePoints(19999)).toBe(4);
  });

  it('returns 2 for under 25 seconds', () => {
    expect(calculatePoints(20000)).toBe(2);
    expect(calculatePoints(24999)).toBe(2);
  });

  it('returns 1 for 25 seconds or more', () => {
    expect(calculatePoints(25000)).toBe(1);
    expect(calculatePoints(30000)).toBe(1);
    expect(calculatePoints(100000)).toBe(1);
  });
});

describe('getStreakMilestone', () => {
  it('returns milestone at 3', () => {
    const m = getStreakMilestone(3);
    expect(m).toEqual({ label: 'Nice!', bonus: 2 });
  });

  it('returns milestone at 5', () => {
    expect(getStreakMilestone(5)).toEqual({ label: 'On Fire!', bonus: 5 });
  });

  it('returns milestone at 10', () => {
    expect(getStreakMilestone(10)).toEqual({
      label: 'Unstoppable!',
      bonus: 10,
    });
  });

  it('returns milestone at 15', () => {
    expect(getStreakMilestone(15)).toEqual({ label: 'LEGENDARY!', bonus: 15 });
  });

  it('returns null for non-milestone streaks', () => {
    expect(getStreakMilestone(1)).toBeNull();
    expect(getStreakMilestone(2)).toBeNull();
    expect(getStreakMilestone(4)).toBeNull();
    expect(getStreakMilestone(7)).toBeNull();
    expect(getStreakMilestone(20)).toBeNull();
  });
});

describe('streak system', () => {
  it('CHECK_ANSWER correct increments streak', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state: AppState = {
      ...initialState,
      val1: 2,
      val2: 3,
      operator: '+' as const,
      answer: '5',
      numOfEnemies: 3,
      previousNumOfEnemies: 3,
      questionStartTime: now,
      streak: 0,
      maxStreak: 0,
      streakBonus: 0,
    };
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.streak).toBe(1);
    vi.restoreAllMocks();
  });

  it('CHECK_ANSWER correct at milestone 3 awards bonus', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state: AppState = {
      ...initialState,
      val1: 2,
      val2: 3,
      operator: '+' as const,
      answer: '5',
      numOfEnemies: 3,
      previousNumOfEnemies: 3,
      questionStartTime: now,
      streak: 2,
      maxStreak: 2,
      streakBonus: 0,
    };
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.streak).toBe(3);
    expect(result.streakBonus).toBe(2); // Nice! milestone
    vi.restoreAllMocks();
  });

  it('CHECK_ANSWER wrong after 3 attempts resets streak', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state: AppState = {
      ...initialState,
      val1: 2,
      val2: 3,
      operator: '+' as const,
      answer: '99',
      numOfEnemies: 3,
      previousNumOfEnemies: 3,
      questionStartTime: now,
      streak: 5,
      maxStreak: 5,
      streakBonus: 0,
      attempts: 2,
      hintLevel: 2,
    };
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.streak).toBe(0);
    expect(result.streakBonus).toBe(0);
    vi.restoreAllMocks();
  });

  it('RESTART resets streak but preserves maxStreak', () => {
    const state: AppState = {
      ...initialState,
      streak: 8,
      maxStreak: 12,
    };
    const result = reducer(state, { type: TYPES.RESTART });
    expect(result.streak).toBe(0);
    expect(result.maxStreak).toBe(12);
  });
});

describe('calculateStars', () => {
  it('returns 3 stars for 90%+ accuracy and <10s avg time', () => {
    // 9 correct out of 10, avg 5s each
    expect(calculateStars(9, 10, 45000)).toBe(3);
  });

  it('returns 2 stars for 70%+ accuracy', () => {
    // 7 correct out of 10, avg 12s each (over 10s so not 3 stars)
    expect(calculateStars(7, 10, 84000)).toBe(2);
  });

  it('returns 2 stars for 90%+ accuracy but slow avg time', () => {
    // 9 correct out of 10, avg 15s each
    expect(calculateStars(9, 10, 135000)).toBe(2);
  });

  it('returns 1 star for below 70% accuracy', () => {
    // 2 correct out of 5
    expect(calculateStars(2, 5, 10000)).toBe(1);
  });

  it('returns 0 for no attempts', () => {
    expect(calculateStars(0, 0, 0)).toBe(0);
  });
});

describe('star rating tracking', () => {
  it('CHECK_ANSWER increments totalAttempts on correct answer', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 3,
      modeType: 'wholeNumber',
      questionStartTime: now,
      totalAttempts: 0,
      correctAttempts: 0,
      totalAnswerTime: 0,
    });
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.totalAttempts).toBe(1);
    expect(result.correctAttempts).toBe(1);
    expect(result.totalAnswerTime).toBe(3000);
    vi.restoreAllMocks();
  });

  it('CHECK_ANSWER increments totalAttempts on wrong answer', () => {
    const state = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '999',
      numOfEnemies: 3,
      modeType: 'wholeNumber',
      totalAttempts: 5,
      correctAttempts: 3,
    });
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.totalAttempts).toBe(6);
    expect(result.correctAttempts).toBe(3); // unchanged
  });

  it('RESTART resets tracking fields', () => {
    const state = makeState({
      totalAttempts: 10,
      correctAttempts: 7,
      totalAnswerTime: 50000,
      starsEarned: 2,
    });
    const result = reducer(state, { type: TYPES.RESTART });
    expect(result.totalAttempts).toBe(0);
    expect(result.correctAttempts).toBe(0);
    expect(result.totalAnswerTime).toBe(0);
    expect(result.starsEarned).toBe(0);
  });

  it('calculates starsEarned on victory', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 1,
      modeType: 'wholeNumber',
      questionStartTime: now,
      totalAttempts: 2,
      correctAttempts: 2,
      totalAnswerTime: 6000,
    });
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });
    expect(result.won).toBe(true);
    expect(result.starsEarned).toBe(3); // 3/3 correct, avg 3s
    vi.restoreAllMocks();
  });
});

describe('generateChoices', () => {
  it('returns exactly 4 numbers', () => {
    const choices = generateChoices(10);
    expect(choices).toHaveLength(4);
  });

  it('includes the correct answer', () => {
    for (let i = 0; i < 20; i++) {
      const correct = Math.floor(Math.random() * 100) - 50;
      const choices = generateChoices(correct);
      expect(choices).toContain(correct);
    }
  });

  it('contains 4 unique values', () => {
    for (let i = 0; i < 20; i++) {
      const choices = generateChoices(42);
      const unique = new Set(choices);
      expect(unique.size).toBe(4);
      expect(choices.every(Number.isInteger)).toBe(true);
    }
  });

  it.each([
    [-0.7, 1],
    [2.51, 2],
  ])(
    'matches the precision of %d with distinct decimal endings after repeated random draws',
    (correct, decimalPlaces) => {
      const random = vi.spyOn(Math, 'random').mockReturnValue(0.5);
      try {
        const choices = generateChoices(correct);
        expect(choices).toHaveLength(4);
        expect(choices).toContain(correct);
        const endings = choices.map((choice) => String(choice).split('.')[1]);
        expect(
          endings.every((ending) => ending?.length === decimalPlaces),
        ).toBe(true);
        expect(new Set(endings).size).toBe(4);
      } finally {
        random.mockRestore();
      }
    },
  );
});

describe('SELECT_LEVEL', () => {
  it('sets mode, difficulty, and enemyCount from level', () => {
    const level = LEVELS[0]; // Addition 1, easy, 5 enemies
    const state = makeState();
    const result = reducer(state, {
      type: TYPES.SELECT_LEVEL,
      payload: level,
    });

    expect(result.mode).toBe('addition');
    expect(result.difficulty).toBe('easy');
    expect(result.numOfEnemies).toBe(5);
    expect(result.currentLevel).toBe(level);
    expect(result.gameScreen).toBe('playing');
    expect(result.operator).toBe('+');
  });

  it('sets subtraction mode for subtraction level', () => {
    const level = LEVELS[3]; // Subtraction 1
    const state = makeState();
    const result = reducer(state, {
      type: TYPES.SELECT_LEVEL,
      payload: level,
    });

    expect(result.mode).toBe('subtraction');
    expect(result.operator).toBe('-');
  });

  it('resets score and attempts', () => {
    const level = LEVELS[0];
    const state = makeState({ score: 50, totalAttempts: 10 });
    const result = reducer(state, {
      type: TYPES.SELECT_LEVEL,
      payload: level,
    });

    expect(result.score).toBe(0);
    expect(result.totalAttempts).toBe(0);
    expect(result.won).toBe(false);
  });
});

describe('COMPLETE_LEVEL', () => {
  it('records progress when a level is completed', () => {
    const level = LEVELS[0];
    const state = makeState({
      currentLevel: level,
      gameScreen: 'playing',
      won: true,
      score: 30,
      totalAttempts: 5,
      correctAttempts: 5,
      totalAnswerTime: 20000,
      starsEarned: 3,
    });
    const result = reducer(state, { type: TYPES.COMPLETE_LEVEL });

    expect(result.gameScreen).toBe('victory');
    expect(result.levelProgress[1]).toBeDefined();
    expect(result.levelProgress[1].completed).toBe(true);
    expect(result.levelProgress[1].stars).toBe(3);
    expect(result.levelProgress[1].bestScore).toBe(30);
  });

  it('keeps best stars from previous attempt', () => {
    const level = LEVELS[0];
    const state = makeState({
      currentLevel: level,
      gameScreen: 'playing',
      won: true,
      score: 10,
      totalAttempts: 5,
      correctAttempts: 3,
      starsEarned: 1,
      levelProgress: {
        1: {
          levelId: 1,
          completed: true,
          stars: 3,
          bestScore: 50,
          bestAccuracy: 100,
        },
      },
    });
    const result = reducer(state, { type: TYPES.COMPLETE_LEVEL });

    expect(result.levelProgress[1].stars).toBe(3); // kept from previous
    expect(result.levelProgress[1].bestScore).toBe(50); // kept from previous
  });

  it('does nothing when no current level', () => {
    const state = makeState({ currentLevel: null });
    const result = reducer(state, { type: TYPES.COMPLETE_LEVEL });
    expect(result).toBe(state);
  });
});

describe('BACK_TO_LEVELS', () => {
  it('returns to level select', () => {
    const state = makeState({
      gameScreen: 'victory',
      currentLevel: LEVELS[0],
      won: true,
    });
    const result = reducer(state, { type: TYPES.BACK_TO_LEVELS });

    expect(result.gameScreen).toBe('levelSelect');
    expect(result.currentLevel).toBeNull();
    expect(result.won).toBe(false);
  });
});

describe('PLAY_FREE', () => {
  it('sets gameScreen to playing with no level', () => {
    const state = makeState({ gameScreen: 'levelSelect' });
    const result = reducer(state, { type: TYPES.PLAY_FREE });

    expect(result.gameScreen).toBe('playing');
    expect(result.currentLevel).toBeNull();
  });
});

describe('answer mode', () => {
  it('fails fast instead of generating choices for division by zero', () => {
    const state = makeState({
      val1: 5,
      val2: 0,
      operator: '/',
      mode: 'division',
      answerMode: 'type',
    });

    expect(() =>
      reducer(state, { type: TYPES.SET_ANSWER_MODE, payload: 'choose' }),
    ).toThrow(/division by zero/i);
  });

  it('scores equivalent typed and multiple-choice answers identically', () => {
    const correctAnswer = computeAnswer(2, '/', 3);
    const exercise = {
      val1: 2,
      val2: 3,
      operator: '/' as const,
      mode: 'division' as const,
      numOfEnemies: 3,
      modeType: 'decimals' as const,
    };

    const typed = reducer(
      makeState({
        ...exercise,
        answer: String(correctAnswer),
        answerMode: 'type',
      }),
      { type: TYPES.CHECK_ANSWER },
    );
    const choiceState = reducer(
      makeState({
        ...exercise,
        answer: '',
        answerMode: 'choose',
        choices: generateChoices(correctAnswer),
      }),
      { type: TYPES.SET_ANSWER, payload: String(correctAnswer) },
    );
    const chosen = reducer(choiceState, { type: TYPES.CHECK_ANSWER });

    expect(choiceState.choices).toContain(correctAnswer);
    expect(typed.recentResults[typed.recentResults.length - 1]).toBe(true);
    expect(chosen.recentResults[chosen.recentResults.length - 1]).toBe(true);
    expect(chosen.numOfEnemies).toBe(typed.numOfEnemies);
    expect(chosen.score).toBe(typed.score);
  });

  it('SET_ANSWER_MODE changes answerMode to choose', () => {
    const state = makeState({ answerMode: 'type' });
    const result = reducer(state, {
      type: TYPES.SET_ANSWER_MODE,
      payload: 'choose',
    });
    expect(result.answerMode).toBe('choose');
    expect(result.choices).toHaveLength(4);
  });

  it('SET_ANSWER_MODE changes answerMode to type', () => {
    const state = makeState({ answerMode: 'choose', choices: [1, 2, 3, 4] });
    const result = reducer(state, {
      type: TYPES.SET_ANSWER_MODE,
      payload: 'type',
    });
    expect(result.answerMode).toBe('type');
    expect(result.choices).toEqual([]);
  });

  it('NEW_PROBLEM generates choices when answerMode is choose', () => {
    const state = makeState({
      answerMode: 'choose',
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
    });
    const result = reducer(state, { type: TYPES.NEW_PROBLEM });
    expect(result.choices).toHaveLength(4);
    const correctAnswer = result.val1 + result.val2;
    expect(result.choices).toContain(correctAnswer);
  });

  it('NEW_PROBLEM does not generate choices when answerMode is type', () => {
    const state = makeState({
      answerMode: 'type',
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
    });
    const result = reducer(state, { type: TYPES.NEW_PROBLEM });
    expect(result.choices).toEqual([]);
  });
});

describe('Boss battles', () => {
  const bossLevel = LEVELS.find((l) => l.isBoss)!;

  it('SELECT_LEVEL with boss level sets isBossLevel, bossHP, bossMaxHP', () => {
    const state = makeState();
    const result = reducer(state, {
      type: TYPES.SELECT_LEVEL,
      payload: bossLevel,
    });

    expect(result.isBossLevel).toBe(true);
    expect(result.bossHP).toBe(5);
    expect(result.bossMaxHP).toBe(5);
    expect(result.numOfEnemies).toBe(1);
  });

  it('SELECT_LEVEL with non-boss level does not set boss fields', () => {
    const normalLevel = LEVELS.find((l) => !l.isBoss)!;
    const state = makeState();
    const result = reducer(state, {
      type: TYPES.SELECT_LEVEL,
      payload: normalLevel,
    });

    expect(result.isBossLevel).toBe(false);
    expect(result.bossHP).toBe(0);
    expect(result.bossMaxHP).toBe(0);
    expect(result.numOfEnemies).toBe(normalLevel.enemyCount);
  });

  it('CHECK_ANSWER correct on boss decrements bossHP but keeps enemy', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 1,
      previousNumOfEnemies: 1,
      modeType: 'wholeNumber',
      questionStartTime: now,
      isBossLevel: true,
      bossHP: 5,
      bossMaxHP: 5,
    });
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });

    expect(result.bossHP).toBe(4);
    expect(result.numOfEnemies).toBe(1);
    expect(result.won).toBe(false);
    expect(result.isBossLevel).toBe(true);
    vi.restoreAllMocks();
  });

  it('CHECK_ANSWER correct when bossHP reaches 0 triggers won', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);
    const state = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 1,
      previousNumOfEnemies: 1,
      modeType: 'wholeNumber',
      questionStartTime: now,
      isBossLevel: true,
      bossHP: 1,
      bossMaxHP: 5,
    });
    const result = reducer(state, { type: TYPES.CHECK_ANSWER });

    expect(result.bossHP).toBe(0);
    expect(result.numOfEnemies).toBe(0);
    expect(result.won).toBe(true);
    // The winning answer is still present until the UI renders victory.
    expect(reducer(result, { type: TYPES.CHECK_ANSWER })).toBe(result);
    vi.restoreAllMocks();
  });

  it('boss points are 3x multiplied', () => {
    const now = Date.now();
    vi.spyOn(Date, 'now').mockReturnValue(now + 3000);

    // Normal level: should get 10 points (under 5s, first attempt)
    const normalState = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 3,
      previousNumOfEnemies: 3,
      modeType: 'wholeNumber',
      questionStartTime: now,
      isBossLevel: false,
      bossHP: 0,
      bossMaxHP: 0,
    });
    const normalResult = reducer(normalState, { type: TYPES.CHECK_ANSWER });

    // Boss level: should get 30 points (10 * 3x)
    const bossState = makeState({
      val1: 2,
      val2: 3,
      operator: '+',
      mode: 'addition',
      answer: '5',
      numOfEnemies: 1,
      previousNumOfEnemies: 1,
      modeType: 'wholeNumber',
      questionStartTime: now,
      isBossLevel: true,
      bossHP: 5,
      bossMaxHP: 5,
    });
    const bossResult = reducer(bossState, { type: TYPES.CHECK_ANSWER });

    expect(normalResult.lastPointsEarned).toBe(10);
    expect(bossResult.lastPointsEarned).toBe(30);
    vi.restoreAllMocks();
  });
});

it('keeps sound and contrast preferences when restarting a battle', () => {
  const restarted = reducer(
    { ...initialState, soundEnabled: false, highContrast: true },
    { type: TYPES.RESTART },
  );
  expect(restarted.soundEnabled).toBe(false);
  expect(restarted.highContrast).toBe(true);
});

describe('daily challenge settings', () => {
  it('keeps scheduled difficulty and avoids adaptive messages on correct and skipped equations', () => {
    const problems = [
      { val1: 2, val2: 3, operator: '+', mode: 'addition', difficulty: 'easy' },
      { val1: 4, val2: 5, operator: '+', mode: 'addition', difficulty: 'easy' },
      { val1: 6, val2: 7, operator: '+', mode: 'addition', difficulty: 'easy' },
      {
        val1: 400,
        val2: 200,
        operator: '-',
        mode: 'subtraction',
        difficulty: 'hard',
      },
      {
        val1: 20,
        val2: 10,
        operator: '+',
        mode: 'addition',
        difficulty: 'medium',
      },
    ];
    let state = reducer(initialState, {
      type: TYPES.START_DAILY_CHALLENGE,
      payload: { problems, date: '2027-01-01' },
    });
    const submit = (answer: string) => {
      state = reducer(
        reducer(state, { type: TYPES.SET_ANSWER, payload: answer }),
        { type: TYPES.CHECK_ANSWER },
      );
    };

    ['5', '9', '13'].forEach(submit);
    expect(state.dailyProblemIndex).toBe(3);
    expect(state.val1).toBe(400);
    expect(state.mode).toBe('subtraction');
    expect(state.difficulty).toBe('hard');
    expect(state.adaptiveMessage).toBeNull();

    ['0', '0', '0'].forEach(submit);
    expect(state.dailyProblemIndex).toBe(4);
    expect(state.val1).toBe(20);
    expect(state.mode).toBe('addition');
    expect(state.difficulty).toBe('medium');
    expect(state.adaptiveMessage).toBeNull();
    expect(state.numOfEnemies).toBe(1);
    expect(state.correctAttempts).toBe(3);
    expect(state.totalAttempts).toBe(6);
  });

  it.each([
    { type: TYPES.SET_MODE, payload: 'division' },
    { type: TYPES.SET_DIFFICULTY, payload: 'hard' },
    { type: TYPES.SET_MODE_TYPES, payload: 'decimal' },
  ] as const)(
    'ignores $type so scheduled equations cannot change',
    (action) => {
      const state = makeState({
        isDailyChallenge: true,
        gameScreen: 'playing',
      });
      expect(reducer(state, action)).toBe(state);
    },
  );
});

describe('structured level settings', () => {
  it.each([
    { type: TYPES.SET_MODE, payload: 'division' },
    { type: TYPES.SET_DIFFICULTY, payload: 'easy' },
  ] as const)('keeps the selected level immutable through $type', (action) => {
    const state = reducer(makeState(), {
      type: TYPES.SELECT_LEVEL,
      payload: LEVELS[2],
    });
    expect(reducer(state, action)).toBe(state);
    expect(state.mode).toBe('addition');
    expect(state.difficulty).toBe('hard');
  });
});

it('preserves tutorial dismissal when restarting and subsequently restoring', () => {
  const restarted = reducer(
    { ...initialState, hasSeenTutorial: true, gameScreen: 'playing' },
    { type: TYPES.RESTART },
  );
  expect(restarted.hasSeenTutorial).toBe(true);
  const restored = reducer(initialState, {
    type: TYPES.RESTORE_STATE,
    payload: { hasSeenTutorial: restarted.hasSeenTutorial },
  });
  expect(restored.showTutorial).toBe(false);
});
