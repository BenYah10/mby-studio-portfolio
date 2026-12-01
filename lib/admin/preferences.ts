/** Display preferences only; no access-control decisions. */
export const zones = ['America/Toronto','Europe/Paris','Europe/Brussels','Europe/London','Africa/Casablanca','Africa/Algiers','Africa/Tunis'] as const;
export type Zone = typeof zones[number];
export type Language = 'fr' | 'en';
export function formatDate(value: string, language: Language, timeZone: Zone) {
  return new Intl.DateTimeFormat(language === 'fr' ? 'fr-CA' : 'en-CA', {dateStyle:'medium',timeStyle:'short',timeZone}).format(new Date(value));
}
