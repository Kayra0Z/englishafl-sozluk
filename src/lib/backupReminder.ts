import { tOf } from "./i18n";
import { LIB } from "./strings";

const DAY = 86_400_000;

export const REMIND_FROM_WORDS = 30;
export const REMIND_AFTER = 30 * DAY;
export const SNOOZE = 14 * DAY;

export function isBackupDue(state: { words: number; lastBackupAt: number; dismissedAt: number }, now: number): boolean {
  if (state.words < REMIND_FROM_WORDS) return false;
  if (now - state.dismissedAt < SNOOZE) return false;
  return now - state.lastBackupAt >= REMIND_AFTER;
}

export function lastBackupLabel(lastBackupAt: number, now: number): string {
  const t = tOf(LIB);
  if (lastBackupAt === 0) return t.neverBackedUp;
  return t.lastBackup(Math.floor((now - lastBackupAt) / DAY));
}
