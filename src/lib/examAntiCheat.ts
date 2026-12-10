export interface TabSwitchTrackerState {
  isAway: boolean;
  lastSwitchAt: number;
}

export function shouldCountTabSwitch(
  state: TabSwitchTrackerState,
  now: number,
  cooldownMs = 1500
): boolean {
  if (state.isAway) return false;
  if (now - state.lastSwitchAt < cooldownMs) return false;
  return true;
}

export function getTabSwitchAction(currentCount: number, maxAllowed: number) {
  const nextCount = currentCount + 1;
  const shouldTerminate = nextCount >= maxAllowed;

  return {
    nextCount,
    shouldTerminate,
    isLastWarning: shouldTerminate,
    message: shouldTerminate
      ? `Excedeste o limite de ${maxAllowed} saídas da aba.`
      : `Aviso ${nextCount}/${maxAllowed}`,
  };
}
