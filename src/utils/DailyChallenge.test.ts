import { createHash } from 'node:crypto';
import {
  generateDailyProblems,
  getTodayKey,
  getDailyStreak,
  getDailyHistory,
  saveDailyResult,
  DailyProblem,
} from './DailyChallenge';

// Mock localStorage
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => {
      store[key] = value;
    },
    removeItem: (key: string) => {
      delete store[key];
    },
    clear: () => {
      store = {};
    },
  };
})();

Object.defineProperty(window, 'localStorage', { value: localStorageMock });

beforeEach(() => {
  localStorageMock.clear();
});

describe('generateDailyProblems', () => {
  it('returns exactly 10 problems', () => {
    const problems = generateDailyProblems();
    expect(problems).toHaveLength(10);
  });

  it('each problem has required fields', () => {
    const problems = generateDailyProblems();
    for (const p of problems) {
      expect(p).toHaveProperty('val1');
      expect(p).toHaveProperty('val2');
      expect(p).toHaveProperty('operator');
      expect(p).toHaveProperty('mode');
      expect(p).toHaveProperty('difficulty');
      expect(typeof p.val1).toBe('number');
      expect(typeof p.val2).toBe('number');
      expect(['+', '-', '*', '/']).toContain(p.operator);
      expect([
        'addition',
        'subtraction',
        'multiplication',
        'division',
      ]).toContain(p.mode);
      expect(['easy', 'medium', 'hard']).toContain(p.difficulty);
    }
  });

  it('is deterministic — same call produces same problems', () => {
    const first = generateDailyProblems();
    const second = generateDailyProblems();
    expect(first).toEqual(second);
  });

  it('division problems divide evenly', () => {
    const problems = generateDailyProblems().filter((p) => p.operator === '/');
    for (const p of problems) {
      expect(p.val1 % p.val2).toBe(0);
    }
  });

  it('keeps all 2026 daily problem sets unchanged', () => {
    const year = Array.from({ length: 365 }, (_, day) =>
      generateDailyProblems(new Date(2026, 0, day + 1)),
    );
    expect(
      createHash('sha256').update(JSON.stringify(year)).digest('hex'),
    ).toBe('13d83013123ae0140044f5ca4ae0a6cc24f949421dc30e441070fff45b284d65');
  });

  it('generates meaningful whole-number division from January 2027', () => {
    const counts = { easy: 0, medium: 0, hard: 0 };
    const ranges = { easy: [1, 9], medium: [10, 99], hard: [100, 999] };
    for (let day = 1; day <= 365; day++) {
      for (const p of generateDailyProblems(new Date(2027, 0, day))) {
        if (p.operator !== '/') continue;
        const difficulty = p.difficulty as keyof typeof ranges;
        const [min, max] = ranges[difficulty];
        counts[difficulty]++;
        expect(p.val1 % p.val2).toBe(0);
        expect(p.val1 / p.val2).toBeGreaterThanOrEqual(2);
        expect(p.val1).toBeGreaterThanOrEqual(min);
        expect(p.val1).toBeLessThanOrEqual(max);
      }
    }
    expect(Object.values(counts).every((count) => count > 0)).toBe(true);
  });

  it('subtraction problems do not go negative', () => {
    const problems = generateDailyProblems().filter((p) => p.operator === '-');
    for (const p of problems) {
      expect(p.val1).toBeGreaterThanOrEqual(p.val2);
    }
  });
});

describe('getTodayKey', () => {
  it('returns YYYY-MM-DD format', () => {
    const key = getTodayKey();
    expect(key).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches current date', () => {
    const key = getTodayKey();
    const d = new Date();
    const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    expect(key).toBe(expected);
  });
});

describe('getDailyStreak', () => {
  it('returns 0 when no history', () => {
    expect(getDailyStreak()).toBe(0);
  });

  it('returns 1 when only today is completed', () => {
    const today = getTodayKey();
    saveDailyResult({ date: today, score: 50, accuracy: 80, completed: true });
    expect(getDailyStreak()).toBe(1);
  });

  it('counts consecutive days', () => {
    const d = new Date();
    for (let i = 0; i < 5; i++) {
      const day = new Date(d);
      day.setDate(day.getDate() - i);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      saveDailyResult({ date: key, score: 50, accuracy: 80, completed: true });
    }
    expect(getDailyStreak()).toBe(5);
  });

  it('stops counting at gap', () => {
    const d = new Date();
    // Complete today and yesterday, skip day before
    for (const offset of [0, 1, 3, 4]) {
      const day = new Date(d);
      day.setDate(day.getDate() - offset);
      const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
      saveDailyResult({ date: key, score: 50, accuracy: 80, completed: true });
    }
    expect(getDailyStreak()).toBe(2); // today + yesterday, gap at day -2
  });
});

describe('saveDailyResult / getDailyHistory', () => {
  it('saves and retrieves a result', () => {
    saveDailyResult({
      date: '2026-03-18',
      score: 100,
      accuracy: 95,
      completed: true,
    });
    const history = getDailyHistory();
    expect(history['2026-03-18']).toEqual({
      date: '2026-03-18',
      score: 100,
      accuracy: 95,
      completed: true,
    });
  });

  it('overwrites previous result for same date', () => {
    saveDailyResult({
      date: '2026-03-18',
      score: 50,
      accuracy: 60,
      completed: false,
    });
    saveDailyResult({
      date: '2026-03-18',
      score: 100,
      accuracy: 95,
      completed: true,
    });
    const history = getDailyHistory();
    expect(history['2026-03-18'].score).toBe(100);
  });
});

it.each([false, true])(
  'preserves a completed daily result when another tab finishes in the same mode (%s)',
  (practice) => {
    const date = '2026-03-18';
    const original = { date, score: 100, accuracy: 95, completed: true };
    saveDailyResult(original, practice);
    saveDailyResult(
      { date, score: 30, accuracy: 70, completed: true },
      practice,
    );
    expect(getDailyHistory(practice)[date]).toEqual(original);

    const otherMode = { date, score: 90, accuracy: 90, completed: true };
    saveDailyResult(otherMode, !practice);
    expect(getDailyHistory(!practice)[date]).toEqual(otherMode);
  },
);

it('repairs a malformed result without dropping other days', () => {
  const earlier = {
    date: '2026-03-17',
    score: 100,
    accuracy: 95,
    completed: true,
  };
  const result = { ...earlier, date: '2026-03-18' };
  localStorage.setItem(
    'dailyChallengeHistory',
    JSON.stringify({
      [earlier.date]: earlier,
      [result.date]: { completed: true, score: 'unknown' },
    }),
  );
  saveDailyResult(result);
  expect(getDailyHistory()).toEqual({
    [earlier.date]: earlier,
    [result.date]: result,
  });
});

it('preserves unavailable history instead of replacing it', () => {
  localStorage.setItem('dailyChallengeHistory', '{broken');
  saveDailyResult({
    date: '2026-03-18',
    score: 100,
    accuracy: 100,
    completed: true,
  });
  expect(localStorage.getItem('dailyChallengeHistory')).toBe('{broken');
});
