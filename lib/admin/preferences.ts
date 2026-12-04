/** Display preferences only; no access-control decisions. */
export const zones = ['America/Toronto','Europe/Paris','Europe/Brussels','Europe/London','Africa/Casablanca','Africa/Algiers','Africa/Tunis'] as const;
export type Zone = typeof zones[number];
export type Language = 'fr' | 'en';
export function formatDate(value: string, language: Language, timeZone: Zone) {
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-CA' : 'en-CA', {dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}

/** UTC instant at the start of a calendar day in the selected display zone. */
export function zonedDayStart(value: string, zone: Zone): Date {
  if (!zones.includes(zone) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error("Invalid calendar date");
  const base = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(base.getTime()) || base.toISOString().slice(0, 10) !== value || base.getUTCFullYear() < 1900 || base.getUTCFullYear() > 9998) throw new Error("Invalid calendar date");
  const formatter = new Intl.DateTimeFormat("en-CA", {timeZone: zone, year:"numeric", month:"2-digit", day:"2-digit", calendar:"gregory", numberingSystem:"latn"});
  function localDay(ms: number) {
    const parts = formatter.formatToParts(new Date(ms));
    const part = (type: string) => parts.find(p => p.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  }
  // The seven supported zones have offsets well within this bounded window.
  let low = base.getTime() - 36 * 3600000, high = base.getTime() + 36 * 3600000;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (localDay(mid) < value) low = mid + 1;
    else high = mid;
  }
  if (localDay(low) !== value) throw new Error("Nonexistent calendar date");
  return new Date(low);
}
export function nextCalendarDay(value: string): string {
  const date = new Date(value + "T00:00:00.000Z");
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) throw new Error("Invalid calendar date");
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0,10);
}
