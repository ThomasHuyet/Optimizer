import { catalog } from './catalog/catalog'
import type { Template } from './catalog/schema'

const CATEGORY_LABELS: Record<Template['category'], string> = {
  sport: 'Sport',
  creatif: 'Créatif',
  cuisine: 'Cuisine',
  evenement: 'Événements et voyages',
  apprentissage: 'Apprentissage',
  pratique: 'Vie pratique',
  entrepreneuriat: 'Entrepreneuriat',
}

function formatDuration({ min, max }: Template['durationDays']): string {
  const inWeeks = min % 7 === 0 && max % 7 === 0 && min >= 14
  const [a, b, unit] = inWeeks ? [min / 7, max / 7, 'sem.'] : [min, max, 'j']
  return a === b ? `${a} ${unit}` : `${a} à ${b} ${unit}`
}

/** Dans la liste, les paramètres pas encore saisis s'affichent « … ». */
const withoutParams = (text: string) => text.replace(/\{[^{}]+\}/g, '…')

export function App() {
  const valid = catalog.filter((entry) => entry.template)
  const invalid = catalog.filter((entry) => entry.errors)

  return (
    <main className="mx-auto max-w-xl px-4 py-8">
      <h1 className="text-3xl font-bold tracking-tight">Optimizer</h1>
      <p className="mt-1 text-slate-400">{valid.length} templates disponibles</p>

      <ul className="mt-6 space-y-3">
        {valid.map(({ file, template }) => (
          <li key={file} className="rounded-xl bg-slate-800 p-4">
            <div className="flex items-baseline justify-between gap-3">
              <h2 className="font-semibold">{withoutParams(template!.title)}</h2>
              <span className="shrink-0 text-sm text-slate-400">{formatDuration(template!.durationDays)}</span>
            </div>
            <p className="mt-1 text-xs uppercase tracking-wide text-sky-400">{CATEGORY_LABELS[template!.category]}</p>
            <p className="mt-2 text-sm text-slate-300">{template!.description}</p>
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
    </main>
  )
}
