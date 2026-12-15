import type { Template } from '../../catalog/schema'
import { TEXT_PARAM_MAX, type LaunchForm } from '../../tracking/launch'
import { Field, inputClass } from '../../ui/components'
import type { UpdateForm } from './LaunchPage'

interface Props {
  template: Template
  form: LaunchForm
  update: UpdateForm
  errors: Record<string, string>
}

export function ParamsScreen({ template, form, update, errors }: Props) {
  const setParam = (key: string, value: string) => update((f) => ({ ...f, params: { ...f.params, [key]: value } }))

  return (
    <div className="space-y-5">
      {(template.params ?? []).map((param) => (
        <Field key={param.key} label={param.required || /facultatif/i.test(param.label) ? param.label : `${param.label} (facultatif)`} error={errors[`param.${param.key}`]}>
          {param.type === 'choice' ? (
            <select className={inputClass} value={form.params[param.key]} onChange={(e) => setParam(param.key, e.target.value)}>
              {!param.required && <option value="">—</option>}
              {param.options!.map((option) => (
                <option key={option}>{option}</option>
              ))}
            </select>
          ) : (
            <input
              className={inputClass}
              type={param.type === 'number' ? 'number' : 'text'}
              inputMode={param.type === 'number' ? 'numeric' : undefined}
              min={param.type === 'number' ? 1 : undefined}
              step={param.type === 'number' ? 1 : undefined}
              maxLength={param.type === 'text' ? TEXT_PARAM_MAX : undefined}
              value={form.params[param.key]}
              onChange={(e) => setParam(param.key, e.target.value)}
            />
          )}
        </Field>
      ))}

      <Field label="Date de début" error={errors.startDate} hint="Une date passée convient si tu as déjà commencé.">
        <input className={inputClass} type="date" value={form.startDate} onChange={(e) => update((f) => ({ ...f, startDate: e.target.value }))} />
      </Field>

      {template.needsTargetDate && (
        <Field label="Date cible" error={errors.targetDate} hint="Le plan est calculé à rebours depuis cette date.">
          <input className={inputClass} type="date" value={form.targetDate} onChange={(e) => update((f) => ({ ...f, targetDate: e.target.value }))} />
        </Field>
      )}
    </div>
  )
}
