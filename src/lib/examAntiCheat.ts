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
