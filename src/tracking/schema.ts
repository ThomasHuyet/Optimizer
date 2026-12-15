/**
 * Schémas Zod du suivi (Goal → GoalStep → LogEntry), d'après la spec V1 du
 * modèle de données et la spec du lancement d'un objectif (15 décembre 2026).
 *
 * Contrairement au catalogue, tout est résolu : plus de référence à un
 * paramètre ni de "ask", seulement des valeurs. Seule exception (extension E1) :
 * départ ou cible d'une mesure à `null` tant que l'utilisateur ne l'a pas fixé.
 */
import { z } from 'zod'
import { isDay } from '../lib/days'
import { ChecklistItem, Schedule } from '../catalog/schema'

/** Jour calendaire "AAAA-MM-JJ". */
export const DayField = z.string().refine(isDay, 'jour attendu au format AAAA-MM-JJ')
/** Instant ISO 8601 en UTC, ex. 2026-12-15T09:51:10.000Z. */
export const Instant = z.iso.datetime()
export const Id = z.uuid()

const NonEmptyText = z.string().trim().min(1)
const PositiveInt = z.int().positive()

// ---------- Config résolue par kind ----------

export const ResolvedConfigS = z.strictObject({})

export const ResolvedConfigC = z.strictObject({
  items: z.array(ChecklistItem),
  userItems: z.boolean(),
  threshold: z.union([PositiveInt, z.literal('all')]),
})

export const ResolvedConfigR = z.strictObject({
  targetSessions: PositiveInt,
  frequency: z.strictObject({ count: PositiveInt, per: z.enum(['day', 'week']) }).optional(),
  sessionMinutes: PositiveInt.optional(),
})

const MeasureValue = z.union([z.number(), z.string().min(1)]).nullable()

export const ResolvedConfigM = z.strictObject({
  metric: NonEmptyText,
  unit: NonEmptyText.optional(),
  direction: z.enum(['up', 'down']),
  scale: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('numeric') }),
    z.strictObject({ type: z.literal('ordinal'), values: z.array(NonEmptyText).min(2) }),
  ]),
  /** null = cible pas encore fixée : l'étape ne peut pas se terminer. */
  target: MeasureValue,
  /** null = départ inconnu : la première mesure saisie le deviendra. */
  baseline: MeasureValue,
})

export const ResolvedConfigW = z.strictObject({
  durationDays: PositiveInt,
})

// ---------- Goal ----------

export const GoalStatus = z.enum(['active', 'paused', 'completed', 'abandoned'])

export const Goal = z.strictObject({
  id: Id,
  templateId: z.string().min(1),
  templateVersion: PositiveInt,
  title: NonEmptyText,
  params: z.record(z.string(), z.union([z.string(), z.number()])),
  startDate: DayField,
  targetDate: DayField.optional(),
  finalStepId: Id,
  status: GoalStatus,
  cycle: PositiveInt,
  previousGoalId: Id.optional(),
  createdAt: Instant,
  completedAt: Instant.optional(),
})
export type Goal = z.infer<typeof Goal>

// ---------- GoalStep ----------

export const StepStatus = z.enum(['locked', 'todo', 'in_progress', 'done', 'skipped'])
export type StepStatus = z.infer<typeof StepStatus>

const goalStepBase = {
  id: Id,
  goalId: Id,
  /** Id de l'étape dans le template, pour les stats futures. */
  sourceStepId: z.string().min(1),
  phaseTitle: NonEmptyText,
  phaseOrder: z.int().nonnegative(),
  order: z.int().nonnegative(),
  title: NonEmptyText,
  description: NonEmptyText.optional(),
  notePrompt: NonEmptyText.optional(),
  schedule: Schedule.optional(),
  /** Ids de GoalStep. */
  dependsOn: z.array(Id),
  mandatory: z.boolean(),
  status: StepStatus,
  unlockedAt: Instant.optional(),
  completedAt: Instant.optional(),
}

export const GoalStep = z.discriminatedUnion('kind', [
  z.strictObject({ ...goalStepBase, kind: z.literal('S'), config: ResolvedConfigS }),
  z.strictObject({ ...goalStepBase, kind: z.literal('C'), config: ResolvedConfigC }),
  z.strictObject({ ...goalStepBase, kind: z.literal('R'), config: ResolvedConfigR }),
  z.strictObject({ ...goalStepBase, kind: z.literal('M'), config: ResolvedConfigM }),
  z.strictObject({ ...goalStepBase, kind: z.literal('W'), config: ResolvedConfigW }),
])
export type GoalStep = z.infer<typeof GoalStep>

// ---------- LogEntry ----------

/** Journal en ajout seul : on n'efface jamais, on ajoute une entrée qui annule. */
export const LogEntry = z.strictObject({
  id: Id,
  goalId: Id,
  stepId: Id,
  at: Instant,
  type: z.enum(['check', 'uncheck', 'item_check', 'item_uncheck', 'session', 'measure', 'note', 'skip', 'cancel']),
  itemId: z.string().min(1).optional(),
  value: z.union([z.number(), z.string()]).optional(),
  minutes: PositiveInt.optional(),
  text: z.string().optional(),
  cancelsId: Id.optional(),
})
export type LogEntry = z.infer<typeof LogEntry>

// ---------- Sauvegarde ----------

export const BACKUP_FORMAT = 'optimizer-backup'

export const Backup = z.strictObject({
  format: z.literal(BACKUP_FORMAT),
  version: z.literal(1),
  exportedAt: Instant,
  goals: z.array(Goal),
  goalSteps: z.array(GoalStep),
  logEntries: z.array(LogEntry),
})
export type Backup = z.infer<typeof Backup>
