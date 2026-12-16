/**
 * Actions du suivi : chaque action ajoute une entrée au journal (ou modifie la
 * config dans les deux cas prévus par la spec), puis recalcule statuts,
 * déblocages et fin de l'objectif. Le tout dans une seule transaction : soit
 * tout est enregistré, soit rien.
 */
import { z } from 'zod'
import { dayOf, type Day } from '../lib/days'
import { db as defaultDb, type OptimizerDB } from './db'
import { earliestEntryDay, instantOn, isBeyond, measureBaseline, recompute } from './progress'
import { Goal, GoalStep, LogEntry } from './schema'

export const NOTE_MAX = 1000
export const ITEM_LABEL_MAX = 80

/** Erreur de saisie à montrer telle quelle à l'utilisateur. */
export class TrackingError extends Error {}

export interface Clock {
  now: Date
  newId: () => string
}

const systemClock = (): Clock => ({ now: new Date(), newId: () => crypto.randomUUID() })

type EntryInput =
  | { type: 'check' | 'session' | 'measure'; day?: Day; minutes?: number; value?: number | string }
  | { type: 'uncheck' | 'skip' }
  | { type: 'item_check' | 'item_uncheck'; itemId: string }
  | { type: 'note'; text: string }

function check<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value)
  if (!parsed.success) throw new Error(`Donnée invalide, rien n'a été enregistré. ${parsed.error.issues[0]?.message ?? ''}`)
  return parsed.data
}

/**
 * Lit l'objectif, applique `change`, recalcule et écrit le tout. `change` reçoit
 * l'étape visée et renvoie l'entrée à ajouter et/ou l'étape modifiée.
 */
async function apply(
  stepId: string,
  db: OptimizerDB,
  clock: Clock,
  change: (ctx: { goal: Goal; step: GoalStep; entries: LogEntry[] }) => { entry?: LogEntry; step?: GoalStep },
): Promise<void> {
  await db.transaction('rw', db.goals, db.goalSteps, db.logEntries, async () => {
    const step = await db.goalSteps.get(stepId)
    if (!step) throw new TrackingError('Cette étape n’existe plus.')
    const goal = await db.goals.get(step.goalId)
    if (!goal) throw new TrackingError('Cet objectif n’existe plus.')
    const [steps, entries] = await Promise.all([
      db.goalSteps.where('goalId').equals(goal.id).toArray(),
      db.logEntries.where('goalId').equals(goal.id).toArray(),
    ])

    const result = change({ goal, step, entries: entries.filter((e) => e.stepId === stepId) })
    if (result.entry) entries.push(check(LogEntry, result.entry))
    const updated = result.step ? check(GoalStep, result.step) : undefined
    const all = steps.map((s) => (s.id === stepId && updated ? updated : s))

    const next = recompute(goal, all, entries, dayOf(clock.now))
    if (result.entry) await db.logEntries.add(result.entry)
    const toWrite = new Map(next.changedSteps.map((s) => [s.id, s]))
    if (updated) toWrite.set(updated.id, next.steps.find((s) => s.id === updated.id)!)
    if (toWrite.size > 0) await db.goalSteps.bulkPut([...toWrite.values()].map((s) => check(GoalStep, s)))
    if (next.goalChanged) await db.goals.put(check(Goal, next.goal))
  })
}

function entryDay(goal: Goal, step: GoalStep, day: Day | undefined, now: Date): string {
  const today = dayOf(now)
  const chosen = day ?? today
  if (chosen > today) throw new TrackingError('Impossible de dater une action dans le futur.')
  const earliest = earliestEntryDay(goal, step)
  if (chosen < earliest) {
    throw new TrackingError(
      earliest > today ? 'Cet objectif n’a pas encore commencé.' : 'Cette date est avant le déblocage de l’étape.',
    )
  }
  return chosen === today ? now.toISOString() : instantOn(chosen, now)
}

/** Ajoute une action au journal d'une étape : coche, session, mesure, item, note ou saut. */
export async function addEntry(stepId: string, input: EntryInput, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  await apply(stepId, db, clock, ({ goal, step }) => {
    if (input.type === 'skip' && (step.mandatory || step.id === goal.finalStepId)) throw new TrackingError('Cette étape ne peut pas être sautée.')
    if (step.status === 'locked') throw new TrackingError('Cette étape est verrouillée : termine d’abord celles dont elle dépend.')
    const base = { id: clock.newId(), goalId: goal.id, stepId, type: input.type }

    switch (input.type) {
      case 'check':
        if (step.kind !== 'S') throw new TrackingError('Seule une action se coche.')
        return { entry: { ...base, at: entryDay(goal, step, input.day, clock.now) } }
      case 'uncheck':
        if (step.kind !== 'S') throw new TrackingError('Seule une action se décoche.')
        return { entry: { ...base, at: clock.now.toISOString() } }
      case 'session': {
        if (step.kind !== 'R') throw new TrackingError('Les sessions se loguent sur une étape à sessions.')
        if (input.minutes !== undefined && !(Number.isInteger(input.minutes) && input.minutes >= 1)) {
          throw new TrackingError('La durée est un nombre entier de minutes, au moins 1.')
        }
        return { entry: { ...base, at: entryDay(goal, step, input.day, clock.now), ...(input.minutes && { minutes: input.minutes }) } }
      }
      case 'measure': {
        if (step.kind !== 'M') throw new TrackingError('Une mesure se saisit sur une étape de mesure.')
        const value = input.value
        if (step.config.scale.type === 'ordinal') {
          if (typeof value !== 'string' || !step.config.scale.values.includes(value)) throw new TrackingError('Choisis une valeur de la liste.')
        } else if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
          throw new TrackingError('La mesure est un nombre positif ou nul.')
        }
        return { entry: { ...base, at: entryDay(goal, step, input.day, clock.now), value } }
      }
      case 'item_check':
      case 'item_uncheck':
        if (step.kind !== 'C' || !step.config.items.some((item) => item.id === input.itemId)) throw new TrackingError('Cet item n’existe plus.')
        return { entry: { ...base, at: clock.now.toISOString(), itemId: input.itemId } }
      case 'note': {
        const text = input.text.trim()
        if (text.length < 1 || text.length > NOTE_MAX) throw new TrackingError(`Une note fait de 1 à ${NOTE_MAX} caractères.`)
        return { entry: { ...base, at: clock.now.toISOString(), text } }
      }
      case 'skip':
        if (step.status === 'skipped' || step.status === 'done') throw new TrackingError('Cette étape est déjà terminée.')
        return { entry: { ...base, at: clock.now.toISOString() } }
    }
  })
}

/** Annule une entrée : ajoute une entrée `cancel`, rien n'est effacé. */
export async function cancelEntry(entryId: string, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  const target = await db.logEntries.get(entryId)
  if (!target) throw new TrackingError('Cette entrée n’existe plus.')
  if (target.type === 'cancel') throw new TrackingError('Une annulation ne s’annule pas : refais l’action.')
  await apply(target.stepId, db, clock, ({ goal, entries }) => {
    if (entries.some((e) => e.type === 'cancel' && e.cancelsId === entryId)) throw new TrackingError('Cette entrée est déjà annulée.')
    return { entry: { id: clock.newId(), goalId: goal.id, stepId: target.stepId, at: clock.now.toISOString(), type: 'cancel', cancelsId: entryId } }
  })
}

/** « Ne plus sauter » : annule le saut en cours. */
export async function unskipStep(stepId: string, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  const entries = await db.logEntries.where('stepId').equals(stepId).toArray()
  const cancelled = new Set(entries.filter((e) => e.type === 'cancel').map((e) => e.cancelsId))
  const skip = entries.filter((e) => e.type === 'skip' && !cancelled.has(e.id)).sort((a, b) => (a.at < b.at ? -1 : 1)).at(-1)
  if (!skip) throw new TrackingError('Cette étape n’est pas sautée.')
  await cancelEntry(skip.id, db, clock)
}

/** Fixe la cible d'une mesure laissée vide au lancement (décision 4). */
export async function setMeasureTarget(stepId: string, target: number | string, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  await apply(stepId, db, clock, ({ step, entries }) => {
    if (step.kind !== 'M') throw new TrackingError('Seule une mesure a une cible.')
    if (step.config.target !== null) throw new TrackingError('La cible est déjà fixée.')
    if (step.config.scale.type === 'ordinal') {
      if (typeof target !== 'string' || !step.config.scale.values.includes(target)) throw new TrackingError('Choisis une valeur de la liste.')
    } else if (typeof target !== 'number' || !Number.isFinite(target) || target < 0) {
      throw new TrackingError('La cible est un nombre positif ou nul.')
    }
    const baseline = measureBaseline(step, entries)
    if (baseline !== null && !isBeyond(step, target, baseline)) {
      throw new TrackingError(step.config.direction === 'down' ? 'La cible doit être sous le départ.' : 'La cible doit être au-delà du départ.')
    }
    return { step: { ...step, config: { ...step.config, target } } }
  })
}

/** Ajoute un item à une checklist qui l'autorise (décision 5). L'identifiant n'est jamais réutilisé. */
export async function addChecklistItem(stepId: string, label: string, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  const text = label.trim()
  if (text.length < 1 || text.length > ITEM_LABEL_MAX) throw new TrackingError(`Un item fait de 1 à ${ITEM_LABEL_MAX} caractères.`)
  await apply(stepId, db, clock, ({ step }) => {
    if (step.kind !== 'C' || !step.config.userItems) throw new TrackingError('Cette checklist ne prend pas d’items en plus.')
    if (step.status === 'locked') throw new TrackingError('Cette étape est verrouillée.')
    const id = `u-${clock.newId().replace(/[^a-z0-9]/gi, '').slice(0, 12).toLowerCase()}`
    return { step: { ...step, config: { ...step.config, items: [...step.config.items, { id, label: text }] } } }
  })
}

/** Retire un item ajouté par l'utilisateur ; ceux du template restent. Son historique est gardé. */
export async function removeChecklistItem(stepId: string, itemId: string, db: OptimizerDB = defaultDb, clock: Clock = systemClock()) {
  await apply(stepId, db, clock, ({ step }) => {
    if (step.kind !== 'C') throw new TrackingError('Seule une checklist a des items.')
    if (!isUserItem(itemId) || !step.config.items.some((item) => item.id === itemId)) throw new TrackingError('Seuls tes items se retirent.')
    return { step: { ...step, config: { ...step.config, items: step.config.items.filter((item) => item.id !== itemId) } } }
  })
}

/** Items ajoutés par l'utilisateur, au lancement (`u-1`) ou pendant le suivi. */
export const isUserItem = (itemId: string) => itemId.startsWith('u-')

/**
 * Met à jour ce qui dépend du temps : attentes arrivées à terme et cascade.
 * À appeler à l'ouverture d'un objectif ou de la liste.
 */
export async function refreshGoals(db: OptimizerDB = defaultDb, now: Date = new Date()): Promise<void> {
  const goals = (await db.goals.toArray()).filter((goal) => goal.status === 'active' || goal.status === 'completed')
  for (const goal of goals) {
    await db.transaction('rw', db.goals, db.goalSteps, db.logEntries, async () => {
      const [steps, entries] = await Promise.all([
        db.goalSteps.where('goalId').equals(goal.id).toArray(),
        db.logEntries.where('goalId').equals(goal.id).toArray(),
      ])
      const fresh = (await db.goals.get(goal.id)) ?? goal
      const next = recompute(fresh, steps, entries, dayOf(now))
      if (next.changedSteps.length > 0) await db.goalSteps.bulkPut(next.changedSteps.map((s) => check(GoalStep, s)))
      if (next.goalChanged) await db.goals.put(check(Goal, next.goal))
    })
  }
}
