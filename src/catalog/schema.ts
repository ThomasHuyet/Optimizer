/**
 * Schémas Zod du catalogue (Template → Phase → StepTemplate).
 *
 * Source : « Optimizer — Spec V1 du modèle de données », avec trois extensions
 * validées le 14 décembre 2026 :
 *  - le seuil d'une checklist (C) peut venir d'un paramètre ;
 *  - la cible et le départ d'une mesure (M) peuvent venir d'un paramètre,
 *    et la cible peut être demandée au lancement ("ask") ;
 *  - la fréquence d'une étape répétée (R) est facultative.
 *
 * Zod vérifie la forme de chaque objet. Les règles entre champs (ids qui
 * existent, pas de cycle…) sont dans rules.ts.
 */
import { z } from 'zod'

/** Slug lisible et stable : minuscules, chiffres et tirets. */
export const Slug = z
  .string()
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'slug attendu : minuscules, chiffres et tirets (ex. piano-7j)')

const NonEmptyText = z.string().trim().min(1)
const PositiveInt = z.int().positive()

/** Référence à un paramètre : {param: "parSemaine", factor: 8} = 8 × la valeur saisie. */
export const ParamRef = z.strictObject({
  param: z.string().min(1),
  factor: z.number().positive().optional(),
})
export type ParamRef = z.infer<typeof ParamRef>

/** Un nombre fixe, ou une référence à un paramètre numérique. */
export const NumOrParam = z.union([z.number().positive(), ParamRef])

export const Category = z.enum([
  'sport',
  'creatif',
  'cuisine',
  'evenement',
  'apprentissage',
  'pratique',
  'entrepreneuriat',
])

export const ParamDef = z.strictObject({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]*$/, 'clé attendue en camelCase, ex. parSemaine'),
  label: NonEmptyText,
  type: z.enum(['text', 'number', 'choice']),
  options: z.array(NonEmptyText).min(2).optional(),
  default: z.union([z.string(), z.number()]).optional(),
  required: z.boolean(),
})
export type ParamDef = z.infer<typeof ParamDef>

export const Schedule = z.strictObject({
  anchor: z.enum(['start', 'target', 'previous']),
  offsetDays: z.int(),
  windowDays: PositiveInt.optional(),
})
export type Schedule = z.infer<typeof Schedule>

// ---------- Config par kind ----------

export const ConfigS = z.strictObject({})

export const ChecklistItem = z.strictObject({
  id: Slug,
  label: NonEmptyText,
})

export const ConfigC = z.strictObject({
  items: z.array(ChecklistItem),
  userItems: z.boolean(),
  threshold: z.union([PositiveInt, z.literal('all'), ParamRef]),
})

export const ConfigR = z.strictObject({
  targetSessions: NumOrParam,
  frequency: z
    .strictObject({
      count: NumOrParam,
      per: z.enum(['day', 'week']),
    })
    .optional(),
  sessionMinutes: PositiveInt.optional(),
})

const MeasureValue = z.union([z.number(), z.string().min(1), ParamRef])

export const ConfigM = z.strictObject({
  metric: NonEmptyText,
  unit: NonEmptyText.optional(),
  direction: z.enum(['up', 'down']),
  scale: z.discriminatedUnion('type', [
    z.strictObject({ type: z.literal('numeric') }),
    z.strictObject({ type: z.literal('ordinal'), values: z.array(NonEmptyText).min(2) }),
  ]),
  // "ask" = valeur demandée au lancement.
  target: MeasureValue,
  baseline: MeasureValue,
})

export const ConfigW = z.strictObject({
  durationDays: PositiveInt,
})

// ---------- Étape ----------

const stepBase = {
  id: Slug,
  order: z.int().nonnegative(),
  title: NonEmptyText,
  description: NonEmptyText.optional(),
  schedule: Schedule.optional(),
  /** Absent = l'étape précédente dans l'ordre global. [] = libre. */
  dependsOn: z.array(Slug).optional(),
  mandatory: z.boolean(),
  optional: z.boolean(),
  notePrompt: NonEmptyText.optional(),
}

/**
 * Union discriminée : le champ `kind` dit quelle forme doit avoir `config`.
 * Une étape R sans `targetSessions` est donc refusée.
 */
export const StepTemplate = z.discriminatedUnion('kind', [
  z.strictObject({ ...stepBase, kind: z.literal('S'), config: ConfigS }),
  z.strictObject({ ...stepBase, kind: z.literal('C'), config: ConfigC }),
  z.strictObject({ ...stepBase, kind: z.literal('R'), config: ConfigR }),
  z.strictObject({ ...stepBase, kind: z.literal('M'), config: ConfigM }),
  z.strictObject({ ...stepBase, kind: z.literal('W'), config: ConfigW }),
])
export type StepTemplate = z.infer<typeof StepTemplate>
export type StepKind = StepTemplate['kind']

export const Phase = z.strictObject({
  id: Slug,
  order: z.int().nonnegative(),
  title: NonEmptyText,
  steps: z.array(StepTemplate).min(1),
})
export type Phase = z.infer<typeof Phase>

export const Template = z.strictObject({
  /** Lien vers le JSON Schema, pour l'autocomplétion dans l'éditeur. Ignoré par l'app. */
  $schema: z.string().optional(),
  id: Slug,
  version: PositiveInt,
  title: NonEmptyText,
  category: Category,
  description: NonEmptyText,
  durationDays: z.strictObject({ min: PositiveInt, max: PositiveInt }),
  needsTargetDate: z.boolean(),
  params: z.array(ParamDef).optional(),
  prerequisites: z.array(NonEmptyText).optional(),
  warnings: z.array(NonEmptyText).optional(),
  finalStepId: Slug,
  cyclable: z.boolean(),
  phases: z.array(Phase).min(1),
})
export type Template = z.infer<typeof Template>
