import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Template } from '../src/catalog/schema'
import { validateTemplate } from '../src/catalog/validate'
import { addDays } from '../src/lib/days'
import { checkLaunch, initialForm, type LaunchForm, type LaunchInput } from '../src/tracking/launch'

const dir = fileURLToPath(new URL('../templates', import.meta.url))

/** Charge et valide un template du catalogue. */
export function loadTemplate(id: string): Template {
  const result = validateTemplate(JSON.parse(readFileSync(`${dir}/${id}.json`, 'utf8')))
  if (!result.ok) throw new Error(`${id} invalide`)
  return result.template
}

export const TEMPLATE_IDS = [
  'biere',
  'city-trip',
  'cuisine-7j',
  'emploi',
  'handstand',
  'langue-palier',
  'marathon',
  'piano-7j',
  'securite-numerique',
]

/** Formulaire rempli avec des valeurs valides : défauts, sinon « Test » ou 2. */
export function filledForm(template: Template, startDate = '2026-12-15', patch: Partial<LaunchForm> = {}): LaunchForm {
  const form = initialForm(template, startDate)
  for (const param of template.params ?? []) {
    if (form.params[param.key] === '' && param.required) form.params[param.key] = param.type === 'number' ? '2' : 'Test'
  }
  if (template.needsTargetDate) form.targetDate = addDays(startDate, template.durationDays.max)
  return { ...form, ...patch }
}

export function validInput(template: Template, form: LaunchForm): LaunchInput {
  const check = checkLaunch(template, form)
  if (!check.input) throw new Error(`saisie refusée : ${JSON.stringify(check.errors)}`)
  return check.input
}

/** UUID prévisibles pour les tests : 00000000-0000-4000-8000-000000000001, …02, … */
export function sequentialIds() {
  let n = 0
  return () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`
}

export const NOW = '2026-12-15T09:00:00.000Z'
