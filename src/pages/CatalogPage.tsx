import { Link } from 'react-router'
import { catalog } from '../catalog/catalog'
import { PageTitle } from '../ui/components'
import { CATEGORY_LABELS, formatDuration, withoutParams } from '../ui/labels'

export function CatalogPage() {
  const valid = catalog.filter((entry) => entry.template)
  const invalid = catalog.filter((entry) => entry.errors)

  return (
    <>
      <PageTitle subtitle={`${valid.length} templates disponibles`}>Catalogue</PageTitle>

      <ul className="space-y-3">
        {valid.map(({ file, template }) => (
          <li key={file}>
            <Link to={`/catalogue/${template!.id}`} className="block rounded-xl bg-slate-800 p-4 hover:bg-slate-700">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="font-semibold">{withoutParams(template!.title)}</h2>
                <span className="shrink-0 text-sm text-slate-400">{formatDuration(template!.durationDays)}</span>
              </div>
              <p className="mt-1 text-xs uppercase tracking-wide text-sky-400">{CATEGORY_LABELS[template!.category]}</p>
              <p className="mt-2 text-sm text-slate-300">{template!.description}</p>
            </Link>
          </li>
        ))}
      </ul>

      {invalid.length > 0 && (
        <section className="mt-8 rounded-xl border border-red-500 p-4 text-sm text-red-300">
          <h2 className="font-semibold">Templates invalides</h2>
          {invalid.map(({ file, errors }) => (
            <p key={file} className="mt-2">
              {file} : {errors!.join(' ; ')}
            </p>
          ))}
        </section>
      )}
    </>
  )
}
