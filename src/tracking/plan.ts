/**
 * Dates prévues et retards d'un objectif. Tout est dérivé : recalculé à chaque
 * affichage à partir du Goal et de ses GoalStep, jamais stocké.
 */
import { addDays, dayOf, maxDay, type Day } from '../lib/days'
import type { Goal, GoalStep } from './schema'

export interface PlannedDates {
  start?: Day
  end?: Day
  /** Pas encore de date : l'étape se place après celle-ci (titre). */
  after?: string
}

/** Dates prévues de chaque étape, par id de GoalStep. */
export function planSteps(goal: Goal, steps: readonly GoalStep[]): Map<string, PlannedDates> {
  const byId = new Map(steps.map((step) => [step.id, step]))
  const plan = new Map<string, PlannedDates>()

  for (const step of steps) {
    const dependency = step.dependsOn.length === 1 ? byId.get(step.dependsOn[0]!) : undefined

    // Une attente dure à partir de son déblocage ; jamais avant le début de l'objectif (extension E3).
    if (step.kind === 'W' && step.unlockedAt) {
      const start = maxDay(dayOf(step.unlockedAt), goal.startDate)
      plan.set(step.id, { start, end: addDays(start, step.config.durationDays) })
      continue
    }

    const schedule = step.schedule
    let start: Day | undefined
    if (schedule?.anchor === 'start') start = addDays(goal.startDate, schedule.offsetDays)
    else if (schedule?.anchor === 'target' && goal.targetDate) start = addDays(goal.targetDate, schedule.offsetDays)
    else if (schedule?.anchor === 'previous' && dependency?.completedAt) {
      start = addDays(dayOf(dependency.completedAt), schedule.offsetDays)
    }

    if (start) {
      const length = step.kind === 'W' ? step.config.durationDays : (schedule?.windowDays ?? 0)
      plan.set(step.id, { start, end: addDays(start, length) })
    } else {
      plan.set(step.id, dependency && dependency.status !== 'done' ? { after: dependency.title } : {})
    }
  }
  return plan
}

const isFinished = (step: GoalStep) => step.status === 'done' || step.status === 'skipped'

/** Étapes en retard : fin prévue avant aujourd'hui et ni faites ni sautées. */
export function lateStepIds(goal: Goal, steps: readonly GoalStep[], today: Day): Set<string> {
  const plan = planSteps(goal, steps)
  return new Set(steps.filter((step) => !isFinished(step) && (plan.get(step.id)?.end ?? today) < today).map((s) => s.id))
}

/**
 * Au lancement : étapes dont la fin prévue tombe avant aujourd'hui ou avant
 * le début, selon la plus tardive des deux dates.
 */
export function lateAtLaunch(goal: Goal, steps: readonly GoalStep[], today: Day): number {
  return lateStepIds(goal, steps, maxDay(today, goal.startDate)).size
}
