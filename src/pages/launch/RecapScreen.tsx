import type { Template } from '../../catalog/schema'
import { dayOf, formatDayLong } from '../../lib/days'
import type { BuiltGoal, LaunchForm } from '../../tracking/launch'
import { lateAtLaunch } from '../../tracking/plan'
import { Card, Field, inputClass, Warning } from '../../ui/components'
import type { UpdateForm } from './LaunchPage'

interface Props {
  template: Template
  form: LaunchForm
  update: UpdateForm
  preview: BuiltGoal
}

export function RecapScreen({ template, form, update, preview }: Props) {
  const late = lateAtLaunch(preview.goal, preview.steps, dayOf())
  const resolvedTitle = preview.goal.title

  return (
    <div className="space-y-5">
      <Field label="Titre de l’objectif">
        <input
          className={inputClass}
          value={form.title ?? resolvedTitle}
          onChange={(e) => update((f) => ({ ...f, title: e.target.value }))}
          onBlur={() => update((f) => ({ ...f, title: f.title?.trim() ? f.title : null }))}
        />
      </Field>

      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-400">Début</dt>
          <dd>{formatDayLong(preview.goal.startDate)}</dd>
          {preview.goal.targetDate && (
            <>
              <dt className="text-slate-400">Date cible</dt>
              <dd>{formatDayLong(preview.goal.targetDate)}</dd>
            </>
          )}
          <dt className="text-slate-400">Étapes</dt>
          <dd>
            {preview.steps.length}
            {form.excluded.length > 0 && ` (${form.excluded.length} retirée${form.excluded.length > 1 ? 's' : ''})`}
          </dd>
        </dl>
      </Card>

      {late > 0 && (
        <Warning>
          {late === 1 ? '1 étape est déjà en retard' : `${late} étapes sont déjà en retard`} avec ces dates. Le plan ne sera pas compressé :
          tu peux changer tes dates ou continuer.
        </Warning>
      )}
      {template.warnings?.map((text) => (
        <Warning key={text}>{text}</Warning>
      ))}
    </div>
  )
}
