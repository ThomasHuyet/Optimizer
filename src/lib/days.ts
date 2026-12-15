/**
 * Jours calendaires au format texte "AAAA-MM-JJ".
 *
 * Un jour n'a pas de fuseau horaire : on le garde en texte plutôt qu'en objet
 * Date (qui, lui, porte une heure et peut décaler d'un jour selon le fuseau).
 * Les calculs passent par UTC, où un jour dure toujours 24 h.
 */

export type Day = string

const DAY = /^\d{4}-\d{2}-\d{2}$/
const MS_PER_DAY = 86_400_000

/** Vrai si le texte est un jour qui existe (refuse 2026-02-30). */
export function isDay(value: string): value is Day {
  if (!DAY.test(value)) return false
  return toUtc(value).toISOString().slice(0, 10) === value
}

function toUtc(day: Day): Date {
  return new Date(`${day}T00:00:00Z`)
}

/** Jour local de l'appareil à cet instant. */
export function dayOf(instant: Date | string = new Date()): Day {
  const d = typeof instant === 'string' ? new Date(instant) : instant
  const month = String(d.getMonth() + 1).padStart(2, '0')
  const date = String(d.getDate()).padStart(2, '0')
  return `${d.getFullYear()}-${month}-${date}`
}

export function addDays(day: Day, days: number): Day {
  return new Date(toUtc(day).getTime() + days * MS_PER_DAY).toISOString().slice(0, 10)
}

/** Nombre de jours de `from` à `to` (négatif si `to` est avant). */
export function diffDays(from: Day, to: Day): number {
  return Math.round((toUtc(to).getTime() - toUtc(from).getTime()) / MS_PER_DAY)
}

/** Le plus tardif des deux jours (le format texte se compare dans l'ordre). */
export function maxDay(a: Day, b: Day): Day {
  return a > b ? a : b
}

const formatter = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
const longFormatter = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })

/** « lun. 21 déc. » */
export function formatDay(day: Day): string {
  return formatter.format(toUtc(day))
}

/** « 21 décembre 2026 » */
export function formatDayLong(day: Day): string {
  return longFormatter.format(toUtc(day))
}
