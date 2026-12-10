import type { LevelProgress } from '../levels';

type Progress = Record<number, LevelProgress>;

export function highestScore(current: number, saved?: number): number {
  return Math.max(
    Number.isFinite(current) ? current : 0,
    saved !== undefined && Number.isFinite(saved) ? saved : 0,
  );
}

/** Keep personal bests already recorded by another tab since this one opened. */
export function mergeLevelProgress(
  current: Progress,
  saved?: Progress,
): Progress {
  if (!saved || typeof saved !== 'object' || Array.isArray(saved))
    return current;
  const merged = { ...current };
  for (const item of Object.values(saved)) {
    if (
      !item ||
      !Number.isInteger(item.levelId) ||
      item.completed !== true ||
      !Number.isFinite(item.stars) ||
      !Number.isFinite(item.bestScore) ||
      !Number.isFinite(item.bestAccuracy)
    )
      continue;
    const mine = merged[item.levelId];
    merged[item.levelId] = mine
      ? {
          levelId: item.levelId,
          completed: true,
          stars: highestScore(mine.stars, item.stars),
          bestScore: highestScore(mine.bestScore, item.bestScore),
          bestAccuracy: highestScore(mine.bestAccuracy, item.bestAccuracy),
        }
      : item;
  }
  return merged;
}
