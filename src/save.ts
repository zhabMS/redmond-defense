export interface SaveData { unlocked: number; best: Record<number, { score: number; stars: number }>; muted: boolean; tutorial: boolean }
const KEY = 'redmond-defense-v1';
const DEFAULT: SaveData = { unlocked: 1, best: {}, muted: false, tutorial: false };

export function loadSave(): SaveData {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...DEFAULT, ...JSON.parse(raw) };
  } catch { /* storage unavailable */ }
  return { ...DEFAULT, best: {} };
}
export function writeSave(s: SaveData) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}
/** Record a finished run; returns true if it is a new best score. */
export function recordResult(s: SaveData, level: number, score: number, stars: number, won: boolean, levelCount: number): boolean {
  const prev = s.best[level];
  const isBest = !prev || score > prev.score;
  if (isBest || stars > (prev?.stars ?? 0)) s.best[level] = { score: Math.max(score, prev?.score ?? 0), stars: Math.max(stars, prev?.stars ?? 0) };
  if (won && level < levelCount) s.unlocked = Math.max(s.unlocked, level + 1);
  writeSave(s);
  return isBest;
}
