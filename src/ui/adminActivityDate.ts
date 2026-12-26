const chileDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function isActivityToday(value: string, now: Date): boolean {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && chileDay.format(date) === chileDay.format(now);
}
