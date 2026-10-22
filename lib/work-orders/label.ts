/** "WO 138" for Infurnia's plain numbers, the number as printed otherwise ("MR-2026-0412"). */
export function workOrderNumber(woNumber: string | null): string | null {
  if (!woNumber) return null;
  return /^\d+$/.test(woNumber) ? `WO ${woNumber}` : woNumber;
}

/** "WO 138 · Kitchen Sanjay Residence", or just the name when there's no number. */
export function workOrderLabel(woNumber: string | null, name: string): string {
  const number = workOrderNumber(woNumber);
  return number ? `${number} · ${name}` : name;
}

/** Suggestions close to the best one; weaker ones only add noise. */
export function closeSuggestions<T extends { score: number }>(suggestions: T[], margin = 0.1): T[] {
  const best = suggestions[0]?.score ?? 0;
  return suggestions.filter((s) => s.score >= best - margin);
}
