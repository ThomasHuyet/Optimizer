/**
 * Moteur du suivi, d'après la spec du suivi d'un objectif (16 décembre 2026).
 *
 * Le journal est la source de vérité : ces fonctions pures relisent les entrées
 * non annulées d'une étape et en déduisent son état, puis recalculent statuts,
 * déblocages en cascade et fin de l'objectif. Mêmes entrées, même résultat :
 * rien n'est lu ni écrit en base ici.
 */
import { addDays, dayOf, diffDays, maxDay, type Day } from '../lib/days'
import { planSteps } from './plan'
import type { Goal, GoalStep, LogEntry } from './schema'

type StepOf<K extends GoalStep['kind']> = Extract<GoalStep, { kind: K }>

/** Entrées qui comptent : ni annulées, ni annulations ; triées par date d'action. */
export function effectiveEntries(entries: readonly LogEntry[]): LogEntry[] {
  const cancelled = new Set(entries.filter((e) => e.type === 'cancel' && e.cancelsId).map((e) => e.cancelsId!))
  return entries
    .filter((e) => e.type !== 'cancel' && !cancelled.has(e.id))
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Ids des entrées annulées, pour les afficher barrées dans l'historique. */
export function cancelledIds(entries: readonly LogEntry[]): Set<string> {
  return new Set(entries.filter((e) => e.type === 'cancel' && e.cancelsId).map((e) => e.cancelsId!))
}

/** Instant (ISO, UTC) du début d'un jour local : sert de date de fin d'une attente. */
export function startOfLocalDay(day: Day): string {
  return new Date(`${day}T00:00:00`).toISOString()
}

/** Instant (ISO) sur le jour choisi, à l'heure locale de `now` : une session d'hier garde l'heure de la saisie. */
export function instantOn(day: Day, now: Date): string {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number]
  const at = new Date(now)
  at.setFullYear(y, m - 1, d)
  return at.toISOString()
}

export interface StepState {
  /** Condition remplie. */
  done: boolean
  /** Date de l'entrée qui a rempli la condition (extension E6). */
  doneAt?: string
  /** Au moins une entrée qui fait avancer l'étape (une note seule ne compte pas, E8). */
  started: boolean
  /** Entre 0 et 1. */
  progress: number
  /** Une entrée « sauter » non annulée : instant du saut. */
  skippedAt?: string
}

const clamp = (value: number) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))

/** Seuil effectif d'une checklist : `all` = tous les items, au moins un (extension E2). */
export function checklistNeed(step: StepOf<'C'>): number {
  return step.config.threshold === 'all' ? step.config.items.length : step.config.threshold
}

/** Items cochés d'une checklist, en rejouant les coches et décochages. */
export function checkedItems(step: StepOf<'C'>, entries: readonly LogEntry[]): Set<string> {
  const present = new Set(step.config.items.map((item) => item.id))
  const checked = new Set<string>()
  for (const entry of effectiveEntries(entries)) {
    if (!entry.itemId || !present.has(entry.itemId)) continue
    if (entry.type === 'item_check') checked.add(entry.itemId)
    if (entry.type === 'item_uncheck') checked.delete(entry.itemId)
  }
  return checked
}

/** Mesures saisies, dans l'ordre des dates. */
export function measures(entries: readonly LogEntry[]): { at: string; value: number | string }[] {
  return effectiveEntries(entries)
    .filter((e) => e.type === 'measure' && e.value !== undefined)
    .map((e) => ({ at: e.at, value: e.value! }))
}

/** Départ d'une mesure : celui de la config, sinon la première mesure saisie (extension E1). */
export function measureBaseline(step: StepOf<'M'>, entries: readonly LogEntry[]): number | string | null {
  return step.config.baseline ?? measures(entries)[0]?.value ?? null
}

/** Position d'une valeur sur l'échelle : le nombre lui-même, ou son rang pour une échelle de niveaux. */
function rank(step: StepOf<'M'>, value: number | string): number {
  const { scale } = step.config
  if (scale.type === 'ordinal') return scale.values.indexOf(String(value))
  return typeof value === 'number' ? value : Number(value)
}

/** Vrai si `value` atteint `target` dans le sens de la mesure. */
export function reaches(step: StepOf<'M'>, value: number | string, target: number | string): boolean {
  const [v, t] = [rank(step, value), rank(step, target)]
  return step.config.direction === 'down' ? v <= t : v >= t
}

/** Vrai si `target` est strictement au-delà de `baseline` dans le sens de la mesure. */
export function isBeyond(step: StepOf<'M'>, target: number | string, baseline: number | string): boolean {
  const [t, b] = [rank(step, target), rank(step, baseline)]
  return step.config.direction === 'down' ? t < b : t > b
}

/** Fin d'une attente : début (déblocage, jamais avant le début de l'objectif) + durée. */
export function waitEnd(goal: Goal, step: StepOf<'W'>): Day | undefined {
  if (!step.unlockedAt) return undefined
  return addDays(maxDay(dayOf(step.unlockedAt), goal.startDate), step.config.durationDays)
}

/** État d'une étape d'après son journal. `entries` = toutes les entrées de l'étape, annulations comprises. */
export function stepState(goal: Goal, step: GoalStep, entries: readonly LogEntry[], today: Day): StepState {
  const effective = effectiveEntries(entries)
  const skippedAt = effective.filter((e) => e.type === 'skip').at(-1)?.at
  const progressing = effective.filter((e) => ['check', 'item_check', 'session', 'measure'].includes(e.type))
  const base = { started: progressing.length > 0, ...(skippedAt && { skippedAt }) }

  switch (step.kind) {
    case 'S': {
      const last = effective.filter((e) => e.type === 'check' || e.type === 'uncheck').at(-1)
      const done = last?.type === 'check'
      return { ...base, done, ...(done && { doneAt: last.at }), progress: done ? 1 : 0 }
    }
    case 'C': {
      const need = checklistNeed(step)
      const present = new Set(step.config.items.map((item) => item.id))
      // On rejoue en notant l'instant où le seuil est franchi pour la dernière fois.
      const checked = new Set<string>()
      let doneAt: string | undefined
      for (const entry of effective) {
        if (!entry.itemId || !present.has(entry.itemId)) continue
        if (entry.type === 'item_check') checked.add(entry.itemId)
        else if (entry.type === 'item_uncheck') checked.delete(entry.itemId)
        else continue
        const reached = need > 0 && checked.size >= need
        if (reached && !doneAt) doneAt = entry.at
        if (!reached) doneAt = undefined
      }
      const done = need > 0 && checked.size >= need
      return { ...base, done, ...(done && doneAt && { doneAt }), progress: need > 0 ? clamp(checked.size / need) : 0 }
    }
    case 'R': {
      const sessions = effective.filter((e) => e.type === 'session')
      const target = step.config.targetSessions
      const done = sessions.length >= target
      return { ...base, done, ...(done && { doneAt: sessions[target - 1]!.at }), progress: clamp(sessions.length / target) }
    }
    case 'M': {
      const values = measures(entries)
      const { target } = step.config
      const last = values.at(-1)
      const done = target !== null && last !== undefined && reaches(step, last.value, target)
      // La condition est remplie depuis la première mesure d'une série qui atteint la cible sans interruption.
      let doneAt: string | undefined
      if (done) {
        for (let i = values.length - 1; i >= 0 && reaches(step, values[i]!.value, target); i--) doneAt = values[i]!.at
      }
      const baseline = measureBaseline(step, entries)
      let progress = 0
      if (done) progress = 1
      else if (target !== null && baseline !== null && last) {
        const span = rank(step, target) - rank(step, baseline)
        progress = span === 0 ? 0 : clamp((rank(step, last.value) - rank(step, baseline)) / span)
      }
      return { ...base, done, ...(doneAt && { doneAt }), progress }
    }
    case 'W': {
      const end = waitEnd(goal, step)
      if (!end) return { ...base, done: false, progress: 0 }
      const done = today >= end
      const start = addDays(end, -step.config.durationDays)
      return {
        ...base,
        done,
        ...(done && { doneAt: startOfLocalDay(end) }),
        progress: clamp(diffDays(start, today) / step.config.durationDays),
      }
    }
  }
}

/** Statut qu'une étape débloquée doit avoir d'après son état. */
function statusFor(step: GoalStep, state: StepState): Pick<GoalStep, 'status' | 'completedAt'> {
  if (state.skippedAt) return { status: 'skipped', completedAt: state.skippedAt }
  if (state.done) return { status: 'done', completedAt: state.doneAt }
  if (step.kind === 'W' || (step.kind !== 'S' && state.started)) return { status: 'in_progress', completedAt: undefined }
  return { status: 'todo', completedAt: undefined }
}

const isFinished = (step: GoalStep) => step.status === 'done' || step.status === 'skipped'

export interface Recomputed {
  goal: Goal
  steps: GoalStep[]
  /** Étapes dont quelque chose a changé, à réécrire en base. */
  changedSteps: GoalStep[]
  goalChanged: boolean
}

function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}

const sameStep = (a: GoalStep, b: GoalStep) =>
  a.status === b.status && a.completedAt === b.completedAt && a.unlockedAt === b.unlockedAt

/**
 * Recalcule statuts, déblocages en cascade et statut de l'objectif.
 * Une étape déjà débloquée ne se reverrouille jamais (spec V1).
 */
export function recompute(goal: Goal, steps: readonly GoalStep[], entries: readonly LogEntry[], today: Day): Recomputed {
  const byStep = new Map<string, LogEntry[]>()
  for (const entry of entries) byStep.set(entry.stepId, [...(byStep.get(entry.stepId) ?? []), entry])

  const current = new Map(steps.map((step) => [step.id, step]))
  const update = (step: GoalStep) => {
    const next = withoutUndefined({ ...step, ...statusFor(step, stepState(goal, step, byStep.get(step.id) ?? [], today)) }) as GoalStep
    current.set(step.id, next)
  }

  for (const step of steps) if (step.status !== 'locked') update(step)

  // Déblocage en cascade : on répète jusqu'à ce que plus rien ne bouge.
  let unlocked = true
  while (unlocked) {
    unlocked = false
    for (const step of current.values()) {
      if (step.status !== 'locked') continue
      const deps = step.dependsOn.map((id) => current.get(id)).filter((dep): dep is GoalStep => dep !== undefined)
      if (!deps.every(isFinished)) continue
      // Extension E7 : débloquée à la plus tardive des fins de ses dépendances.
      const unlockedAt = deps.map((dep) => dep.completedAt!).sort().at(-1)
      update({ ...step, status: 'todo', unlockedAt })
      unlocked = true
    }
  }

  const nextSteps = steps.map((step) => current.get(step.id)!)
  const changedSteps = nextSteps.filter((step, i) => !sameStep(step, steps[i]!))

  // Fin de l'objectif : l'étape finale faite le termine ; annulée, il redevient actif (extension E5).
  const final = current.get(goal.finalStepId)
  let nextGoal = goal
  if (goal.status === 'active' && final?.status === 'done') nextGoal = { ...goal, status: 'completed', completedAt: final.completedAt }
  else if (goal.status === 'completed' && final?.status !== 'done') {
    nextGoal = { ...goal, status: 'active' }
    delete nextGoal.completedAt
  } else if (goal.status === 'completed' && final?.completedAt && final.completedAt !== goal.completedAt) {
    nextGoal = { ...goal, completedAt: final.completedAt }
  }

  return { goal: nextGoal, steps: nextSteps, changedSteps, goalChanged: nextGoal !== goal }
}

/** Avancement de l'objectif : moyenne des étapes non sautées (spec V1). */
export function goalProgress(goal: Goal, steps: readonly GoalStep[], entries: readonly LogEntry[], today: Day): number {
  const counted = steps.filter((step) => step.status !== 'skipped')
  if (counted.length === 0) return 0
  const total = counted.reduce((sum, step) => {
    if (step.status === 'done') return sum + 1
    if (step.status === 'locked') return sum
    return sum + stepState(goal, step, entries.filter((e) => e.stepId === step.id), today).progress
  }, 0)
  return total / counted.length
}

/**
 * Rythme d'une étape à sessions : écart entre sessions faites et attendues à ce jour.
 * Positif = d'avance. `undefined` sans fréquence, avant le début, ou une fois l'étape terminée.
 */
export function sessionPace(goal: Goal, steps: readonly GoalStep[], step: GoalStep, entries: readonly LogEntry[], today: Day): number | undefined {
  if (step.kind !== 'R' || !step.config.frequency || step.status === 'locked' || isFinished(step)) return undefined
  const start = planSteps(goal, steps).get(step.id)?.start ?? (step.unlockedAt && maxDay(dayOf(step.unlockedAt), goal.startDate))
  if (!start || today < start) return undefined
  const { count, per } = step.config.frequency
  const elapsed = diffDays(start, today) + 1
  const expected = Math.min(step.config.targetSessions, Math.floor((count * elapsed) / (per === 'week' ? 7 : 1)))
  const done = effectiveEntries(entries).filter((e) => e.type === 'session').length
  return done - expected
}

/** Premier jour où l'on peut dater une action sur cette étape : son déblocage, au plus tôt le début de l'objectif. */
export function earliestEntryDay(goal: Goal, step: GoalStep): Day {
  return step.unlockedAt ? maxDay(dayOf(step.unlockedAt), goal.startDate) : goal.startDate
}
