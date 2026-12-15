import { useState } from 'react'
import { orderedSteps } from '../../catalog/rules'
import type { StepTemplate, Template } from '../../catalog/schema'
import { ITEM_LABEL_MAX, keptSteps, resolveText, type BuiltGoal, type LaunchForm } from '../../tracking/launch'
import { lateAtLaunch, planSteps } from '../../tracking/plan'
import { dayOf } from '../../lib/days'
import { Button, Card, Field, inputClass, Warning } from '../../ui/components'
import { describeStep, formatPlanned, KIND_LABELS } from '../../ui/labels'
import type { UpdateForm } from './LaunchPage'

interface Props {
  template: Template
  form: LaunchForm
  update: UpdateForm
  errors: Record<string, string>
  warnings: Record<string, string>
  preview: BuiltGoal
}

export function StepsScreen({ template, form, update, errors, warnings, preview }: Props) {
  const plan = planSteps(preview.goal, preview.steps)
  const previewOf = (step: StepTemplate) => preview.steps.find((s) => s.sourceStepId === step.id)
  const kept = new Set(keptSteps(template, form.excluded).map((s) => s.id))
  const phases = [...template.phases].sort((a, b) => a.order - b.order)
  const optionalCount = orderedSteps(template).filter((s) => s.optional).length
  const late = lateAtLaunch(preview.goal, preview.steps, dayOf())

  const toggle = (id: string, keep: boolean) =>
    update((f) => ({ ...f, excluded: keep ? f.excluded.filter((x) => x !== id) : [...f.excluded, id] }))

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-400">
        {optionalCount > 0 ? 'Décoche les étapes optionnelles que tu ne veux pas. ' : ''}
        Les dates sont calculées à partir de tes dates de début et cible.
      </p>
      {late > 0 && <Warning>{late === 1 ? '1 étape est déjà en retard' : `${late} étapes sont déjà en retard`} avec ces dates.</Warning>}
      {phases.map((phase) => (
        <section key={phase.id}>
          <h2 className="mb-2 font-semibold">{resolveText(phase.title, form.params)}</h2>
          <div className="space-y-2">
            {[...phase.steps]
              .sort((a, b) => a.order - b.order)
              .map((step) => {
                const isKept = kept.has(step.id)
                const built = previewOf(step)
                const detail = built && (built.kind === 'R' || built.kind === 'W') ? describeStep(built) : ''
                return (
                  <Card key={step.id} className={isKept ? '' : 'opacity-50'}>
                    <div className="flex items-start gap-3">
                      {step.optional && (
                        <input
                          type="checkbox"
                          aria-label={`Garder « ${step.title} »`}
                          className="mt-1 size-4 accent-sky-500"
                          checked={isKept}
                          onChange={(e) => toggle(step.id, e.target.checked)}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-3">
                          <h3 className="font-medium">{resolveText(step.title, form.params)}</h3>
                          <span className="shrink-0 text-xs text-slate-500">{KIND_LABELS[step.kind]}</span>
                        </div>
                        <p className="text-sm text-slate-400">
                          {isKept ? formatPlanned(built && plan.get(built.id)) : 'Retirée du plan'}
                          {isKept && detail && ` · ${detail}`}
                        </p>
                        {isKept && step.kind === 'C' && step.config.userItems && (
                          <ItemsEditor step={step} form={form} update={update} error={errors[`items.${step.id}`]} />
                        )}
                        {isKept && step.kind === 'M' && <MeasureInputs step={step} form={form} update={update} errors={errors} />}
                        {isKept && warnings[step.id] && (
                          <div className="mt-3">
                            <Warning>{warnings[step.id]}</Warning>
                          </div>
                        )}
                      </div>
                    </div>
                  </Card>
                )
              })}
          </div>
        </section>
      ))}
    </div>
  )
}

type Checklist = Extract<StepTemplate, { kind: 'C' }>
type Measure = Extract<StepTemplate, { kind: 'M' }>

function ItemsEditor({ step, form, update, error }: { step: Checklist; form: LaunchForm; update: UpdateForm; error?: string }) {
  const [draft, setDraft] = useState('')
  const items = form.userItems[step.id] ?? []
  const setItems = (next: string[]) => update((f) => ({ ...f, userItems: { ...f.userItems, [step.id]: next } }))
  const add = () => {
    if (draft.trim() === '') return
    setItems([...items, draft.trim()])
    setDraft('')
  }

  return (
    <div className="mt-3 space-y-2 text-sm">
      {step.config.items.length > 0 && (
        <ul className="list-disc pl-5 text-slate-400">
          {step.config.items.map((item) => (
            <li key={item.id}>{resolveText(item.label, form.params)}</li>
          ))}
        </ul>
      )}
      {items.map((label, index) => (
        <div key={index} className="flex items-center gap-2">
          <span className="flex-1 rounded-lg bg-slate-700 px-3 py-1.5">{label}</span>
          <button type="button" className="text-slate-400 hover:text-red-400" onClick={() => setItems(items.filter((_, i) => i !== index))}>
            Retirer
          </button>
        </div>
      ))}
      <div className="flex gap-2">
        <input
          className={inputClass}
          placeholder="Ajouter un item"
          maxLength={ITEM_LABEL_MAX}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
        />
        <Button variant="secondary" onClick={add}>
          Ajouter
        </Button>
      </div>
      {error && <p className="text-red-400">{error}</p>}
    </div>
  )
}

function MeasureInputs({ step, form, update, errors }: { step: Measure; form: LaunchForm; update: UpdateForm; errors: Record<string, string> }) {
  const { config } = step
  const fields = (['baseline', 'target'] as const).filter((field) => config[field] === 'ask')
  if (fields.length === 0) return null
  const values = form.measures[step.id] ?? { target: '', baseline: '' }
  const set = (field: 'target' | 'baseline', value: string) =>
    update((f) => ({ ...f, measures: { ...f.measures, [step.id]: { ...values, [field]: value } } }))
  const unit = config.unit ? ` (${config.unit})` : ''

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {fields.map((field) => (
        <Field
          key={field}
          label={`${field === 'baseline' ? 'Départ' : 'Cible'}${unit}`}
          error={errors[`measure.${step.id}.${field}`]}
          hint={field === 'baseline' ? 'Vide : ta première mesure servira de départ.' : 'Vide : tu la fixeras plus tard.'}
        >
          {config.scale.type === 'ordinal' ? (
            <select className={inputClass} value={values[field]} onChange={(e) => set(field, e.target.value)}>
              <option value="">Je ne sais pas encore</option>
              {config.scale.values.map((value) => (
                <option key={value}>{value}</option>
              ))}
            </select>
          ) : (
            <input className={inputClass} inputMode="decimal" value={values[field]} onChange={(e) => set(field, e.target.value)} />
          )}
        </Field>
      ))}
    </div>
  )
}
