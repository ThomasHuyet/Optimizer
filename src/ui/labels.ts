import type { Template } from '../catalog/schema'
import { formatDay } from '../lib/days'
import type { PlannedDates } from '../tracking/plan'
import type { GoalStep, StepStatus } from '../tracking/schema'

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
