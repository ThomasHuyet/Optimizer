import { Link, useParams } from 'react-router'
import { templateById } from '../catalog/catalog'
import { Card, PageTitle, Warning } from '../ui/components'
import { CATEGORY_LABELS, formatDuration, KIND_LABELS, withoutParams } from '../ui/labels'
import { NotFoundPage } from './NotFoundPage'

export function TemplatePage() {
  const template = templateById(useParams().templateId)
  if (!template) return <NotFoundPage message="Ce template n’existe pas." />

  const phases = [...template.phases].sort((a, b) => a.order - b.order)

  return (
    <>
      <Link to="/catalogue" className="text-sm text-sky-400 hover:underline">
        ← Catalogue
      </Link>
      <div className="mt-3">
        <PageTitle subtitle={`${CATEGORY_LABELS[template.category]} · ${formatDuration(template.durationDays)}`}>
          {withoutParams(template.title)}
        </PageTitle>
      </div>
      <p className="text-slate-300">{template.description}</p>

      {template.prerequisites && (
        <section className="mt-6">
          <h2 className="font-semibold">Prérequis</h2>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-300">
            {template.prerequisites.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      )}
      {template.warnings && (
        <div className="mt-6 space-y-2">
          {template.warnings.map((text) => (
            <Warning key={text}>{text}</Warning>
          ))}
        </div>
      )}

      <section className="mt-6 space-y-4">
        {phases.map((phase) => (
          <Card key={phase.id}>
            <h2 className="font-semibold">{withoutParams(phase.title)}</h2>
            <ol className="mt-2 space-y-1 text-sm">
              {[...phase.steps]
                .sort((a, b) => a.order - b.order)
                .map((step) => (
                  <li key={step.id} className="flex justify-between gap-3">
                    <span className="text-slate-200">
                      {withoutParams(step.title)}
                      {step.optional && <span className="text-slate-500"> (optionnelle)</span>}
                    </span>
                    <span className="shrink-0 text-slate-500">{KIND_LABELS[step.kind]}</span>
                  </li>
                ))}
            </ol>
          </Card>
        ))}
      </section>

      <Link
        to={`/catalogue/${template.id}/lancer`}
        className="mt-8 block rounded-lg bg-sky-500 px-4 py-3 text-center font-semibold text-slate-950 hover:bg-sky-400"
      >
        Lancer cet objectif
      </Link>
    </>
  )
}
