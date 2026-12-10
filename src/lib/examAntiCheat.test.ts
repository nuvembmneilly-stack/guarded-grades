import { describe, expect, it } from "vitest";
import { getTabSwitchAction, shouldCountTabSwitch } from "./examAntiCheat";

describe("examAntiCheat", () => {
  it("counts a single tab departure only once even if blur and visibilitychange fire together", () => {
    const state = { isAway: false, lastSwitchAt: 0 };
    const t0 = 10_000;

    expect(shouldCountTabSwitch(state, t0)).toBe(true);

    // Immediately after departure, window is away and within cooldown -> ignore duplicate events
    state.isAway = true;
    state.lastSwitchAt = t0;
    expect(shouldCountTabSwitch(state, t0 + 10)).toBe(false);
    expect(shouldCountTabSwitch(state, t0 + 500)).toBe(false);

    // Returning focus within cooldown does not immediately trigger another count on quick flicker
    state.isAway = false;
    expect(shouldCountTabSwitch(state, t0 + 800)).toBe(false);

    // After cooldown and returning focus, next real departure counts once
    expect(shouldCountTabSwitch(state, t0 + 1600)).toBe(true);
  });

  it("formats warning and termination messages accurately", () => {
    expect(getTabSwitchAction(0, 3)).toEqual({
      nextCount: 1,
      shouldTerminate: false,
      isLastWarning: false,
      message: "Aviso 1/3",
    });

    expect(getTabSwitchAction(2, 3)).toEqual({
      nextCount: 3,
      shouldTerminate: true,
      isLastWarning: true,
      message: "Excedeste o limite de 3 saídas da aba.",
    });
  });
});
