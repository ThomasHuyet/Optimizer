/**
 * Règles croisées d'un template : ce que Zod ne peut pas vérifier seul parce
 * qu'elles relient plusieurs champs entre eux.
 *
 * À appeler sur un template déjà validé par le schéma Zod.
 */
import type { ParamDef, ParamRef, StepTemplate, Template } from './schema'

export interface RuleError {
  /** Où se trouve le problème, ex. "phases.base.steps.endurance". */
  path: string
  message: string
}

/** Étapes dans l'ordre global : phases triées par `order`, puis étapes triées par `order`. */
export function orderedSteps(template: Template): StepTemplate[] {
  return [...template.phases]
    .sort((a, b) => a.order - b.order)
    .flatMap((phase) => [...phase.steps].sort((a, b) => a.order - b.order))
}

/**
 * Dépendances effectives de chaque étape : `dependsOn` s'il est écrit,
 * sinon l'étape précédente dans l'ordre global (aucune pour la première).
 */
export function effectiveDependencies(template: Template): Map<string, string[]> {
  const deps = new Map<string, string[]>()
  const steps = orderedSteps(template)
  steps.forEach((step, index) => {
    const previous = steps[index - 1]
    deps.set(step.id, step.dependsOn ?? (previous ? [previous.id] : []))
  })
  return deps
}

const PLACEHOLDER = /\{([^{}]+)\}/g

function isParamRef(value: unknown): value is ParamRef {
  return typeof value === 'object' && value !== null && 'param' in value
}

export function checkTemplate(template: Template): RuleError[] {
  const errors: RuleError[] = []
  const report = (path: string, message: string) => errors.push({ path, message })

  // ---------- Paramètres ----------
  const params = new Map<string, ParamDef>()
  for (const param of template.params ?? []) {
    const path = `params.${param.key}`
    if (params.has(param.key)) report(path, `clé de paramètre en double : ${param.key}`)
    params.set(param.key, param)

    if (param.type === 'choice' && !param.options) report(path, 'un paramètre choice doit avoir des options')
    if (param.type !== 'choice' && param.options) report(path, 'options réservées au type choice')
    if (param.default !== undefined) {
      if (param.type === 'number' && typeof param.default !== 'number') report(path, 'default doit être un nombre')
      if (param.type !== 'number' && typeof param.default !== 'string') report(path, 'default doit être un texte')
      if (param.type === 'choice' && param.options && !param.options.includes(String(param.default))) {
        report(path, `default "${param.default}" absent des options`)
      }
    }
  }

  /** Un paramètre utilisable sans risque de valeur vide : obligatoire ou avec une valeur par défaut. */
  const checkParamUse = (path: string, key: string, expected?: ParamDef['type']) => {
    const param = params.get(key)
    if (!param) {
      report(path, `paramètre inconnu : ${key}`)
      return undefined
    }
    if (!param.required && param.default === undefined) {
      report(path, `le paramètre ${key} est facultatif sans valeur par défaut : il peut être vide`)
    }
    if (expected && param.type !== expected) {
      report(path, `le paramètre ${key} doit être de type ${expected} (trouvé : ${param.type})`)
    }
    return param
  }

  const checkText = (path: string, text: string | undefined) => {
    if (!text) return
    for (const match of text.matchAll(PLACEHOLDER)) checkParamUse(path, match[1]!)
  }
  checkText('title', template.title)
  checkText('description', template.description)

  // ---------- Durée ----------
  if (template.durationDays.min > template.durationDays.max) {
    report('durationDays', 'min doit être inférieur ou égal à max')
  }

  // ---------- Phases et étapes : unicité ----------
  const phaseIds = new Set<string>()
  const phaseOrders = new Set<number>()
  const stepIds = new Set<string>()
  for (const phase of template.phases) {
    const phasePath = `phases.${phase.id}`
    if (phaseIds.has(phase.id)) report(phasePath, `id de phase en double : ${phase.id}`)
    if (phaseOrders.has(phase.order)) report(phasePath, `order de phase en double : ${phase.order}`)
    phaseIds.add(phase.id)
    phaseOrders.add(phase.order)
    checkText(`${phasePath}.title`, phase.title)

    const stepOrders = new Set<number>()
    for (const step of phase.steps) {
      const stepPath = `${phasePath}.steps.${step.id}`
      if (stepIds.has(step.id)) report(stepPath, `id d'étape en double dans le template : ${step.id}`)
      if (stepOrders.has(step.order)) report(stepPath, `order d'étape en double dans la phase : ${step.order}`)
      stepIds.add(step.id)
      stepOrders.add(step.order)
    }
  }

  // ---------- Étape finale ----------
  const finalStep = orderedSteps(template).find((step) => step.id === template.finalStepId)
  if (!finalStep) {
    report('finalStepId', `aucune étape n'a l'id ${template.finalStepId}`)
  } else if (finalStep.optional) {
    report('finalStepId', "l'étape finale ne peut pas être optionnelle")
  }

  // ---------- Règles par étape ----------
  const deps = effectiveDependencies(template)
  const stepById = new Map(orderedSteps(template).map((step) => [step.id, step]))
  let hasTargetAnchor = false

  for (const phase of template.phases) {
    for (const step of phase.steps) {
      const path = `phases.${phase.id}.steps.${step.id}`

      checkText(`${path}.title`, step.title)
      checkText(`${path}.description`, step.description)
      checkText(`${path}.notePrompt`, step.notePrompt)

      if (step.mandatory && step.optional) report(path, 'mandatory et optional ne peuvent pas être vrais ensemble')

      for (const dep of step.dependsOn ?? []) {
        if (dep === step.id) report(`${path}.dependsOn`, 'une étape ne peut pas dépendre d’elle-même')
        else if (!stepIds.has(dep)) report(`${path}.dependsOn`, `étape inconnue : ${dep}`)
      }
      if (step.dependsOn && new Set(step.dependsOn).size !== step.dependsOn.length) {
        report(`${path}.dependsOn`, 'dépendance en double')
      }

      const schedule = step.schedule
      if (schedule) {
        if (schedule.anchor === 'target') hasTargetAnchor = true
        if (schedule.anchor === 'previous' && deps.get(step.id)?.length !== 1) {
          report(`${path}.schedule`, 'anchor "previous" exige exactement une dépendance')
        }
        // Extension E4 : retirer l'étape optionnelle laisserait cette étape sans ancre.
        const anchorStep = schedule.anchor === 'previous' ? stepById.get(deps.get(step.id)?.[0] ?? '') : undefined
        if (anchorStep?.optional) {
          report(`${path}.schedule`, `anchor "previous" sur une étape optionnelle (${anchorStep.id}) : interdit`)
        }
        if (schedule.anchor === 'start' && schedule.offsetDays < 0) {
          report(`${path}.schedule`, 'ancrage sur le début : offsetDays doit être ≥ 0')
        }
        if (schedule.anchor === 'target' && schedule.offsetDays > 0) {
          report(`${path}.schedule`, 'ancrage sur la date cible : offsetDays doit être ≤ 0 (à rebours)')
        }
        if (schedule.anchor === 'previous' && schedule.offsetDays < 0) {
          report(`${path}.schedule`, 'ancrage sur l’étape précédente : offsetDays doit être ≥ 0')
        }
      }

      switch (step.kind) {
        case 'C': {
          const { items, userItems, threshold } = step.config
          const itemIds = new Set<string>()
          for (const item of items) {
            if (itemIds.has(item.id)) report(`${path}.config.items`, `item en double : ${item.id}`)
            itemIds.add(item.id)
            checkText(`${path}.config.items.${item.id}`, item.label)
          }
          if (!userItems && items.length === 0) {
            report(`${path}.config`, 'checklist vide : ajoute des items ou autorise userItems')
          }
          if (typeof threshold === 'number' && !userItems && threshold > items.length) {
            report(`${path}.config.threshold`, `seuil ${threshold} supérieur au nombre d'items (${items.length})`)
          }
          if (isParamRef(threshold)) checkParamUse(`${path}.config.threshold`, threshold.param, 'number')
          break
        }
        case 'R': {
          const { targetSessions, frequency } = step.config
          if (isParamRef(targetSessions)) checkParamUse(`${path}.config.targetSessions`, targetSessions.param, 'number')
          if (frequency && isParamRef(frequency.count)) {
            checkParamUse(`${path}.config.frequency.count`, frequency.count.param, 'number')
          }
          break
        }
        case 'M': {
          const { scale, direction, target, baseline } = step.config
          if (scale.type === 'ordinal') {
            if (direction !== 'up') report(`${path}.config.direction`, 'une échelle ordinale va toujours vers le haut (up)')
            if (scale.values.includes('ask')) report(`${path}.config.scale`, '"ask" est réservé, pas une valeur d’échelle')
            if (new Set(scale.values).size !== scale.values.length) report(`${path}.config.scale`, 'valeur d’échelle en double')
          }
          for (const [field, value] of [
            ['target', target],
            ['baseline', baseline],
          ] as const) {
            const fieldPath = `${path}.config.${field}`
            if (value === 'ask') continue
            if (isParamRef(value)) {
              if (scale.type === 'numeric') {
                checkParamUse(fieldPath, value.param, 'number')
              } else {
                if (value.factor !== undefined) report(fieldPath, 'factor interdit sur une échelle ordinale')
                const param = checkParamUse(fieldPath, value.param, 'choice')
                const outside = param?.options?.filter((option) => !scale.values.includes(option)) ?? []
                if (outside.length > 0) {
                  report(fieldPath, `options du paramètre ${value.param} absentes de l'échelle : ${outside.join(', ')}`)
                }
              }
            } else if (scale.type === 'numeric' && typeof value !== 'number') {
              report(fieldPath, 'échelle numérique : nombre, paramètre ou "ask" attendu')
            } else if (scale.type === 'ordinal' && (typeof value !== 'string' || !scale.values.includes(value))) {
              report(fieldPath, `échelle ordinale : "${String(value)}" n'est pas dans ${scale.values.join(', ')}`)
            }
          }
          break
        }
        case 'S':
        case 'W':
          break
      }
    }
  }

  if (template.needsTargetDate !== hasTargetAnchor) {
    report(
      'needsTargetDate',
      hasTargetAnchor
        ? 'au moins une étape est ancrée sur la date cible : needsTargetDate doit valoir true'
        : 'aucune étape ancrée sur la date cible : needsTargetDate doit valoir false',
    )
  }

  // ---------- Cycles de dépendances ----------
  const cycle = findCycle(deps)
  if (cycle) report('phases', `cycle de dépendances : ${cycle.join(' → ')}`)

  return errors
}

/** Renvoie un cycle trouvé dans le graphe des dépendances, ou null. */
function findCycle(deps: Map<string, string[]>): string[] | null {
  const state = new Map<string, 'visiting' | 'done'>()
  const stack: string[] = []

  const visit = (id: string): string[] | null => {
    if (state.get(id) === 'done') return null
    if (state.get(id) === 'visiting') return [...stack.slice(stack.indexOf(id)), id]
    state.set(id, 'visiting')
    stack.push(id)
    for (const dep of deps.get(id) ?? []) {
      if (!deps.has(dep)) continue // étape inconnue, déjà signalée
      const found = visit(dep)
      if (found) return found
    }
    stack.pop()
    state.set(id, 'done')
    return null
  }

  for (const id of deps.keys()) {
    const found = visit(id)
    if (found) return found
  }
  return null
}
