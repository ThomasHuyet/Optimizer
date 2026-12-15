/**
 * Lancement d'un objectif : de la saisie de l'assistant au Goal et à ses GoalStep.
 *
 * Tout est pur (aucune écriture) : `checkLaunch` valide la saisie brute,
 * `buildGoal` construit l'objectif. L'écran de confirmation écrit ensuite
 * le résultat en base (voir repo.ts).
 */
import { effectiveDependencies, orderedSteps } from '../catalog/rules'
import type { ParamDef, ParamRef, StepTemplate, Template } from '../catalog/schema'
import { isDay, type Day } from '../lib/days'
import type { Goal, GoalStep } from './schema'

// ---------- Saisie ----------

/** Ce que l'utilisateur tape dans l'assistant, tel quel (texte brut). */
export interface LaunchForm {
  /** Clé de paramètre → valeur saisie. */
  params: Record<string, string>
  startDate: string
  targetDate: string
  /** Titre modifié au récapitulatif ; null = titre résolu du template. */
  title: string | null
  /** Ids (template) des étapes optionnelles décochées. */
  excluded: string[]
  /** Id d'étape C → libellés ajoutés par l'utilisateur. */
  userItems: Record<string, string[]>
  /** Id d'étape M → valeurs saisies pour les champs "ask". */
  measures: Record<string, { target: string; baseline: string }>
}

export type MeasureValue = number | string | null

/** Saisie convertie et validée, prête pour `buildGoal`. */
export interface LaunchInput {
  params: Record<string, string | number>
  startDate: Day
  targetDate?: Day
  title?: string
  excluded: string[]
  userItems: Record<string, string[]>
  measures: Record<string, { target: MeasureValue; baseline: MeasureValue }>
}

export interface LaunchCheck {
  /** Clé de champ → message. Clés : param.<clé>, startDate, targetDate, measure.<étape>.target|baseline, items.<étape>. */
  errors: Record<string, string>
  /** Avertissements non bloquants, par étape. */
  warnings: Record<string, string>
  /** Présent seulement s'il n'y a aucune erreur. */
  input?: LaunchInput
}

export const TEXT_PARAM_MAX = 60
export const ITEM_LABEL_MAX = 80

/** Valeurs de départ du formulaire : valeurs par défaut, début aujourd'hui. */
export function initialForm(template: Template, today: Day): LaunchForm {
  const params: Record<string, string> = {}
  for (const param of template.params ?? []) params[param.key] = param.default === undefined ? '' : String(param.default)
  const measures: LaunchForm['measures'] = {}
  for (const step of orderedSteps(template)) {
    if (step.kind === 'M' && (step.config.target === 'ask' || step.config.baseline === 'ask')) {
      measures[step.id] = { target: '', baseline: '' }
    }
  }
  return { params, startDate: today, targetDate: '', title: null, excluded: [], userItems: {}, measures }
}

/** Étapes gardées, dans l'ordre global. */
export function keptSteps(template: Template, excluded: readonly string[]): StepTemplate[] {
  return orderedSteps(template).filter((step) => !(step.optional && excluded.includes(step.id)))
}

const isParamRef = (value: unknown): value is ParamRef =>
  typeof value === 'object' && value !== null && 'param' in value

/** Remplace chaque {clé} par sa valeur ; une valeur manquante s'affiche « … ». */
export function resolveText(text: string, params: Record<string, string | number | undefined>): string {
  return text.replace(/\{([^{}]+)\}/g, (_, key: string) => {
    const value = params[key]
    return value === undefined || value === '' ? '…' : String(value)
  })
}

function parseParam(param: ParamDef, raw: string): { value?: string | number; error?: string } {
  const text = raw.trim()
  if (text === '') return param.required ? { error: 'Champ obligatoire' } : {}
  switch (param.type) {
    case 'text':
      return text.length > TEXT_PARAM_MAX ? { error: `${TEXT_PARAM_MAX} caractères maximum` } : { value: text }
    case 'number':
      return /^\d+$/.test(text) && Number(text) >= 1 ? { value: Number(text) } : { error: 'Nombre entier supérieur ou égal à 1' }
    case 'choice':
      return param.options?.includes(text) ? { value: text } : { error: 'Choisis une des options' }
  }
}

type MeasureConfig = Extract<StepTemplate, { kind: 'M' }>['config']

/** Convertit une valeur saisie pour un champ "ask" ; '' = pas encore connue. */
function parseMeasure(config: MeasureConfig, raw: string): { value: MeasureValue; error?: string } {
  const text = raw.trim()
  if (text === '') return { value: null }
  if (config.scale.type === 'ordinal') {
    return config.scale.values.includes(text) ? { value: text } : { value: null, error: 'Choisis une valeur de la liste' }
  }
  const number = Number(text.replace(',', '.'))
  return Number.isFinite(number) && number >= 0 ? { value: number } : { value: null, error: 'Nombre positif ou nul attendu' }
}

/** Valeur d'une référence à un paramètre : nombre × facteur, ou texte tel quel. */
function paramValue(ref: ParamRef, params: Record<string, string | number>): string | number | undefined {
  const value = params[ref.param]
  if (typeof value === 'number') return value * (ref.factor ?? 1)
  return value
}

/** Rang d'une valeur sur l'échelle de la mesure, pour comparer départ et cible. */
function rank(config: MeasureConfig, value: string | number): number {
  return config.scale.type === 'ordinal' ? config.scale.values.indexOf(String(value)) : Number(value)
}

/**
 * Valide la saisie. Les erreurs bloquent ; les avertissements s'affichent seulement.
 * Les règles sont celles de la section « Saisie et règles de validation » de la spec.
 */
export function checkLaunch(template: Template, form: LaunchForm): LaunchCheck {
  const errors: Record<string, string> = {}
  const warnings: Record<string, string> = {}

  // Paramètres
  const params: Record<string, string | number> = {}
  for (const param of template.params ?? []) {
    const { value, error } = parseParam(param, form.params[param.key] ?? '')
    if (error) errors[`param.${param.key}`] = error
    else if (value !== undefined) params[param.key] = value
  }

  // Dates
  if (!isDay(form.startDate)) errors.startDate = 'Date de début invalide'
  let targetDate: Day | undefined
  if (template.needsTargetDate) {
    if (!isDay(form.targetDate)) errors.targetDate = 'Date cible obligatoire'
    else if (isDay(form.startDate) && form.targetDate <= form.startDate) errors.targetDate = 'La date cible doit être après le début'
    else targetDate = form.targetDate
  }

  // Étapes gardées
  const measures: LaunchInput['measures'] = {}
  const userItems: Record<string, string[]> = {}
  for (const step of keptSteps(template, form.excluded)) {
    if (step.kind === 'C') {
      const labels = (form.userItems[step.id] ?? []).map((label) => label.trim())
      if (labels.some((label) => label === '' || label.length > ITEM_LABEL_MAX)) {
        errors[`items.${step.id}`] = `Chaque item fait de 1 à ${ITEM_LABEL_MAX} caractères`
      }
      if (step.config.userItems) userItems[step.id] = labels
      const total = step.config.items.length + labels.length
      const threshold = isParamRef(step.config.threshold)
        ? Math.ceil(Number(paramValue(step.config.threshold, params) ?? 0))
        : step.config.threshold
      if (threshold === 'all' && total === 0) {
        warnings[step.id] = 'Ajoute au moins un item pour pouvoir terminer cette étape, maintenant ou plus tard.'
      } else if (typeof threshold === 'number' && threshold > total) {
        const missing = threshold - total
        warnings[step.id] = `Ajoute au moins ${missing} item${missing > 1 ? 's' : ''} pour pouvoir terminer cette étape, maintenant ou plus tard.`
      }
    }

    if (step.kind === 'M') {
      const config = step.config
      const raw = form.measures[step.id] ?? { target: '', baseline: '' }
      const resolved: Record<'target' | 'baseline', MeasureValue> = { target: null, baseline: null }
      const errorKey: Record<'target' | 'baseline', string> = {
        target: `measure.${step.id}.target`,
        baseline: `measure.${step.id}.baseline`,
      }
      for (const field of ['target', 'baseline'] as const) {
        const source = config[field]
        if (source === 'ask') {
          const { value, error } = parseMeasure(config, raw[field])
          if (error) errors[errorKey[field]] = error
          resolved[field] = value
        } else if (isParamRef(source)) {
          errorKey[field] = `param.${source.param}`
          resolved[field] = paramValue(source, params) ?? null
        } else {
          resolved[field] = source
        }
      }
      measures[step.id] = resolved

      const { target, baseline } = resolved
      if (target === null) {
        warnings[step.id] = 'Sans cible, cette étape ne pourra pas se terminer : tu pourras la fixer plus tard.'
      } else if (baseline !== null) {
        const ahead = config.direction === 'up' ? rank(config, target) > rank(config, baseline) : rank(config, target) < rank(config, baseline)
        if (!ahead) {
          const key = errors[errorKey.target] ? errorKey.baseline : errorKey.target
          errors[key] ??= `La cible (${target}) doit être ${config.direction === 'up' ? 'au-dessus' : 'en dessous'} du départ (${baseline})`
        }
      }
    }
  }

  if (Object.keys(errors).length > 0) return { errors, warnings }
  const title = form.title?.trim()
  return {
    errors,
    warnings,
    input: {
      params,
      startDate: form.startDate,
      targetDate,
      title: title ? title : undefined,
      excluded: form.excluded,
      userItems,
      measures,
    },
  }
}

// ---------- Construction ----------

export interface BuiltGoal {
  goal: Goal
  steps: GoalStep[]
}

/**
 * Construit le Goal et ses GoalStep à partir d'un template et d'une saisie validée.
 * `now` = instant de création (ISO) ; `newId` est remplaçable pour les tests.
 */
export function buildGoal(
  template: Template,
  input: LaunchInput,
  now: string,
  newId: () => string = () => crypto.randomUUID(),
): BuiltGoal {
  const goalId = newId()
  const kept = keptSteps(template, input.excluded)
  const keptIds = new Set(kept.map((step) => step.id))

  const uuidOf = new Map<string, string>()
  for (const step of kept) uuidOf.set(step.id, newId())

  // Une dépendance retirée est remplacée par ses propres dépendances, de proche en proche.
  const templateDeps = effectiveDependencies(template)
  const resolveDeps = (stepId: string): string[] =>
    (templateDeps.get(stepId) ?? []).flatMap((dep) => (keptIds.has(dep) ? [dep] : resolveDeps(dep)))

  const phaseOf = new Map<string, { title: string; order: number }>()
  for (const phase of template.phases) {
    for (const step of phase.steps) phaseOf.set(step.id, { title: resolveText(phase.title, input.params), order: phase.order })
  }

  const text = (value: string | undefined) => (value === undefined ? undefined : resolveText(value, input.params))

  const steps = kept.map((step): GoalStep => {
    const dependsOn = [...new Set(resolveDeps(step.id))].map((dep) => uuidOf.get(dep)!)
    const unlocked = dependsOn.length === 0
    const phase = phaseOf.get(step.id)!
    const base = {
      id: uuidOf.get(step.id)!,
      goalId,
      sourceStepId: step.id,
      phaseTitle: phase.title,
      phaseOrder: phase.order,
      order: step.order,
      title: resolveText(step.title, input.params),
      description: text(step.description),
      notePrompt: text(step.notePrompt),
      schedule: step.schedule,
      dependsOn,
      mandatory: step.mandatory,
      status: unlocked ? (step.kind === 'W' ? 'in_progress' : 'todo') : 'locked',
      unlockedAt: unlocked ? now : undefined,
    } as const
    return withoutUndefined({ ...base, ...resolveConfig(step, input) }) as GoalStep
  })

  const goal: Goal = withoutUndefined({
    id: goalId,
    templateId: template.id,
    templateVersion: template.version,
    title: input.title ?? resolveText(template.title, input.params),
    params: input.params,
    startDate: input.startDate,
    targetDate: input.targetDate,
    finalStepId: uuidOf.get(template.finalStepId)!,
    status: 'active',
    cycle: 1,
    createdAt: now,
  })

  return { goal, steps }
}

function resolveConfig(step: StepTemplate, input: LaunchInput): Pick<GoalStep, 'kind' | 'config'> {
  const num = (value: number | ParamRef) => (isParamRef(value) ? Number(paramValue(value, input.params)) : value)
  /** Les champs entiers (sessions, seuil, fréquence) sont arrondis à l'entier supérieur. */
  const int = (value: number | ParamRef) => Math.max(1, Math.ceil(num(value)))

  switch (step.kind) {
    case 'S':
      return { kind: 'S', config: {} }
    case 'C': {
      const { items, userItems, threshold } = step.config
      const added = (input.userItems[step.id] ?? []).map((label, index) => ({ id: `u-${index + 1}`, label }))
      return {
        kind: 'C',
        config: {
          items: [...items.map((item) => ({ ...item, label: resolveText(item.label, input.params) })), ...added],
          userItems,
          threshold: threshold === 'all' ? 'all' : int(threshold),
        },
      }
    }
    case 'R': {
      const { targetSessions, frequency, sessionMinutes } = step.config
      return {
        kind: 'R',
        config: withoutUndefined({
          targetSessions: int(targetSessions),
          frequency: frequency && { count: int(frequency.count), per: frequency.per },
          sessionMinutes,
        }),
      }
    }
    case 'M': {
      const { metric, unit, direction, scale } = step.config
      const measure = input.measures[step.id] ?? { target: null, baseline: null }
      return { kind: 'M', config: withoutUndefined({ metric, unit, direction, scale, target: measure.target, baseline: measure.baseline }) }
    }
    case 'W':
      return { kind: 'W', config: { durationDays: step.config.durationDays } }
  }
}

/** Retire les champs `undefined` : l'export JSON et les comparaisons restent propres. */
function withoutUndefined<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T
}
