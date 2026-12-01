import { expect, it, vi } from "vitest";

vi.stubGlobal("addEventListener", () => undefined);
vi.stubGlobal("matchMedia", () => ({ matches: false }));
const { INSTALL_BACKOFF, shouldOfferInstall } = await import("./install");

const now = 100 * INSTALL_BACKOFF;
const state = (visits: number, installDismissals: number, installDismissedAt: number) => ({
  visits,
  installDismissals,
  installDismissedAt,
});

it("never offers on the first visit", () => {
  expect(shouldOfferInstall(state(1, 0, 0), now)).toBe(false);
  expect(shouldOfferInstall(state(2, 0, 0), now)).toBe(true);
});

it("waits 14 days after a dismissal and stops after three", () => {
  expect(shouldOfferInstall(state(5, 1, now - INSTALL_BACKOFF + 1), now)).toBe(false);
  expect(shouldOfferInstall(state(5, 1, now - INSTALL_BACKOFF), now)).toBe(true);
  expect(shouldOfferInstall(state(5, 3, 0), now)).toBe(false);
});
