import { readStoredRecord, writeStoredRecord } from './StoredRecord';

export interface DailyProblem {
  val1: number;
  val2: number;
  operator: string;
  mode: string;
  difficulty: string;
}

// Seeded random number generator (same date = same problems)
function seededRandom(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff;
    return s / 0x7fffffff;
  };
}

function dateSeed(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

// Keep previously issued daily challenges stable, including in other time zones.
const DIVISION_RULES_V2_START = 20270101;

export function generateDailyProblems(date = new Date()): DailyProblem[] {
  const seed = dateSeed(date);
  const rand = seededRandom(seed);
  const operations = ['addition', 'subtraction', 'multiplication', 'division'];
  const operators = ['+', '-', '*', '/'];
  const difficulties = ['easy', 'medium', 'hard'];
  const problems: DailyProblem[] = [];

  for (let i = 0; i < 10; i++) {
    const opIdx = Math.floor(rand() * 4);
    const diffIdx = Math.min(Math.floor(rand() * 3), 2);
    const mode = operations[opIdx];
    const operator = operators[opIdx];
    const difficulty = difficulties[diffIdx];

    // Generate numbers based on difficulty
    const ranges = { easy: [1, 9], medium: [10, 99], hard: [100, 999] };
    const [min, max] = ranges[difficulty as keyof typeof ranges];
    let val1 = Math.floor(rand() * (max - min + 1)) + min;
    const secondRoll = rand();
    let val2 = Math.floor(secondRoll * (max - min + 1)) + min;

    // Ensure division is clean
    if (operator === '/') {
      if (seed < DIVISION_RULES_V2_START) {
        val2 = Math.max(val2, 2);
        val1 = val2 * Math.floor(rand() * (max / val2)) || val2;
      } else {
        // Leave room for a quotient of at least two and keep the dividend
        // in its difficulty band. Consume the same draws as the old rules.
        const maxDivisor = Math.floor(max / 2);
        val2 = Math.min(
          maxDivisor,
          2 + Math.floor(secondRoll * (maxDivisor - 1)),
        );
        const minQuotient = Math.max(2, Math.ceil(min / val2));
        const maxQuotient = Math.floor(max / val2);
        const quotient = Math.min(
          maxQuotient,
          minQuotient + Math.floor(rand() * (maxQuotient - minQuotient + 1)),
        );
        val1 = val2 * quotient;
      }
    }
    // Ensure subtraction doesn't go negative (for whole number mode)
    if (operator === '-' && val2 > val1) {
      [val1, val2] = [val2, val1];
    }

    problems.push({ val1, val2, operator, mode, difficulty });
  }
  return problems;
}

export function getTodayKey(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface DailyResult {
  date: string;
  score: number;
  accuracy: number;
  completed: boolean;
}

export function getDailyHistoryKey(practiceMode: boolean): string {
  return practiceMode ? 'dailyPracticeHistory' : 'dailyChallengeHistory';
}

export function getDailyHistory(
  practiceMode = false,
): Record<string, DailyResult> {
  const saved = readStoredRecord<Record<string, DailyResult>>(
    getDailyHistoryKey(practiceMode),
  );
  return saved.status === 'ok' ? saved.value : {};
}

export function saveDailyResult(
  result: DailyResult,
  practiceMode = false,
): void {
  const key = getDailyHistoryKey(practiceMode);
  const saved = readStoredRecord<Record<string, DailyResult>>(key);
  if (saved.status === 'unavailable') return;
  const history = saved.status === 'ok' ? saved.value : {};
  const existing = history[result.date];
  // Once a completion is recorded, a previously opened tab must not
  // replace it when that tab finishes later.
  if (
    existing?.completed === true &&
    Number.isFinite(existing.score) &&
    Number.isFinite(existing.accuracy)
  ) {
    return;
  }
  writeStoredRecord(key, { ...history, [result.date]: result });
}

export function getDailyStreak(
  practiceMode = false,
  today = new Date(),
): number {
  const history = getDailyHistory(practiceMode);
  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key = getTodayKey(d);
    if (history[key]?.completed) {
      streak++;
    } else if (i > 0) {
      break; // Gap found (skip today if not yet completed)
    }
  }
  return streak;
}
