/** "<1 min", "10 min", "3 h", "4 g", "2 mesi", "1,5 anni": when a card comes back. */
export function formatInterval(days: number): string {
  const minutes = days * 24 * 60;
  if (minutes < 1) return '<1 min';
  if (minutes < 60) return `${String(Math.round(minutes))} min`;
  if (days < 1) return `${String(Math.round(minutes / 60))} h`;
  if (days < 30) return `${String(Math.round(days))} g`;
  if (days < 365) {
    const months = Math.round(days / 30);
    return months === 1 ? '1 mese' : `${String(months)} mesi`;
  }
  const years = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 1 }).format(days / 365);
  return years === '1' ? '1 anno' : `${years} anni`;
}
