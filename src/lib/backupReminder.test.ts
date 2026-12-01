import { describe, expect, it } from "vitest";
import { isBackupDue, lastBackupLabel } from "./backupReminder";

const DAY = 86_400_000;
const now = 400 * DAY;

describe("isBackupDue", () => {
  it("reminds once there are words to lose and no recent backup", () => {
    expect(isBackupDue({ words: 30, lastBackupAt: 0, dismissedAt: 0 }, now)).toBe(true);
    expect(isBackupDue({ words: 30, lastBackupAt: now - 31 * DAY, dismissedAt: 0 }, now)).toBe(true);
  });

  it("stays quiet with few words, a fresh backup, or after being dismissed", () => {
    expect(isBackupDue({ words: 29, lastBackupAt: 0, dismissedAt: 0 }, now)).toBe(false);
    expect(isBackupDue({ words: 500, lastBackupAt: now - 5 * DAY, dismissedAt: 0 }, now)).toBe(false);
    expect(isBackupDue({ words: 500, lastBackupAt: 0, dismissedAt: now - 13 * DAY }, now)).toBe(false);
    expect(isBackupDue({ words: 500, lastBackupAt: 0, dismissedAt: now - 15 * DAY }, now)).toBe(true);
  });
});

describe("lastBackupLabel", () => {
  it("says how old the backup is", () => {
    expect(lastBackupLabel(0, now)).toBe("Kelimeleriniz hiç yedeklenmedi");
    expect(lastBackupLabel(now - 45 * DAY, now)).toBe("Son yedek 45 gün önce alındı");
  });
});
