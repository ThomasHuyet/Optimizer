import type { Template } from '../catalog/schema'
import { formatDay } from '../lib/days'
import type { PlannedDates } from '../tracking/plan'
import type { GoalStep, LogEntry, StepStatus } from '../tracking/schema'

export const CATEGORY_LABELS: Record<Template['category'], string> = {
  sport: 'Sport',
  creatif: 'Créatif',
  cuisine: 'Cuisine',
  evenement: 'Événements et voyages',
  apprentissage: 'Apprentissage',
  pratique: 'Vie pratique',
  entrepreneuriat: 'Entrepreneuriat',
}

export const KIND_LABELS: Record<GoalStep['kind'], string> = {
  S: 'Action',
  C: 'Checklist',
  R: 'Sessions',
  M: 'Mesure',
  W: 'Attente',
}

export const STATUS_LABELS: Record<StepStatus, string> = {
  locked: 'Verrouillée',
  todo: 'À faire',
  in_progress: 'En cours',
  done: 'Faite',
  skipped: 'Sautée',
}

export function formatDuration({ min, max }: Template['durationDays']): string {
  const inWeeks = min % 7 === 0 && max % 7 === 0 && min >= 14
  const [a, b, unit] = inWeeks ? [min / 7, max / 7, 'sem.'] : [min, max, 'j']
  return a === b ? `${a} ${unit}` : `${a} à ${b} ${unit}`
}

/** « lun. 21 déc. », « 21 déc. → 4 janv. », « Après « Brasser » » ou « Sans date ». */
export function formatPlanned(planned: PlannedDates | undefined): string {
  if (planned?.start && planned.end && planned.end !== planned.start) return `${formatDay(planned.start)} → ${formatDay(planned.end)}`
  if (planned?.start) return formatDay(planned.start)
  if (planned?.after) return `Après « ${planned.after} »`
  return 'Sans date'
}

/** Résumé d'une étape résolue : « 40 sessions · 5 par semaine ». */
export function describeStep(step: GoalStep): string {
  switch (step.kind) {
    case 'S':
      return ''
    case 'C': {
      const { items, threshold } = step.config
      const needed = threshold === 'all' ? 'tous à cocher' : `${threshold} à cocher`
      return `${items.length} item${items.length > 1 ? 's' : ''} · ${needed}`
    }
    case 'R': {
      const { targetSessions, frequency, sessionMinutes } = step.config
      return [
        `${targetSessions} session${targetSessions > 1 ? 's' : ''}`,
        frequency && `${frequency.count} par ${frequency.per === 'week' ? 'semaine' : 'jour'}`,
        sessionMinutes && `${sessionMinutes} min`,
      ]
        .filter(Boolean)
        .join(' · ')
    }
    case 'M': {
      const { metric, unit, baseline, target } = step.config
      const suffix = unit ? ` ${unit}` : ''
      return `${metric} : ${baseline ?? 'départ à mesurer'} → ${target ?? 'cible à fixer'}${target !== null ? suffix : ''}`
    }
    case 'W':
      return `${step.config.durationDays} jours`
  }
}

/** Dans la liste, les paramètres pas encore saisis s'affichent « … ». */
export const withoutParams = (text: string) => text.replace(/\{[^{}]+\}/g, '…')

/** « 1,05 » ou « B1 », avec l'unité si elle existe. */
export function formatMeasure(value: number | string, unit?: string): string {
  const text = typeof value === 'number' ? value.toLocaleString('fr-FR', { maximumFractionDigits: 3 }) : value
  return unit ? `${text} ${unit}` : text
}

/** Libellé d'une entrée du journal pour l'historique d'une étape. */
export function describeEntry(entry: LogEntry, step: GoalStep): string {
  const unit = step.kind === 'M' ? step.config.unit : undefined
  const itemLabel = () => (step.kind === 'C' ? (step.config.items.find((item) => item.id === entry.itemId)?.label ?? 'item retiré') : '')
  switch (entry.type) {
    case 'check':
      return 'Faite'
    case 'uncheck':
      return 'Décochée'
    case 'item_check':
      return `Coché : ${itemLabel()}`
    case 'item_uncheck':
      return `Décoché : ${itemLabel()}`
    case 'session':
      return entry.minutes ? `Session de ${entry.minutes} min` : 'Session'
    case 'measure':
      return `Mesure : ${formatMeasure(entry.value!, unit)}`
    case 'note':
      return `Note : ${entry.text}`
    case 'skip':
      return 'Étape sautée'
    case 'cancel':
      return 'Annulation'
  }
}

/** « +2 d'avance », « 3 de retard » ou « dans les temps ». */
export function formatPace(gap: number): string {
  if (gap > 0) return `${gap} d’avance`
  if (gap < 0) return `${-gap} de retard`
  return 'dans les temps'
}

/** Instant affiché en jour et heure locaux : « mer. 16 déc., 18:02 ». */
export function formatInstant(instant: string): string {
  return new Date(instant).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
}
