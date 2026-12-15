import { useLiveQuery } from 'dexie-react-hooks'
import { Link } from 'react-router'
import { dayOf, diffDays, formatDay } from '../lib/days'
import { db } from '../tracking/db'
import { lastExportAt, listGoals } from '../tracking/repo'
import { PageTitle, Warning } from '../ui/components'

/** Délai d'effacement de Safari pour un site non installé : on rappelle de sauvegarder au même rythme. */
export const BACKUP_REMINDER_DAYS = 7

export function GoalsPage() {
  // useLiveQuery relit la base dès qu'elle change : la liste se met à jour toute seule.
  const goals = useLiveQuery(() => listGoals())
  const stepCounts = useLiveQuery(async () => {
    const counts = new Map<string, number>()
    for (const step of await db.goalSteps.toArray()) counts.set(step.goalId, (counts.get(step.goalId) ?? 0) + 1)
    return counts
  })
  const lastExport = useLiveQuery(() => lastExportAt(), [], undefined)

  if (!goals) return null

  const needsBackup =
    goals.length > 0 && lastExport !== undefined && (lastExport === null || diffDays(dayOf(lastExport), dayOf()) > BACKUP_REMINDER_DAYS)

  return (
    <>
      <PageTitle
        subtitle={
          <Link to="/sauvegarde" className="text-sky-400 hover:underline">
            Sauvegarde
          </Link>
        }
      >
        Mes objectifs
      </PageTitle>

      {needsBackup && (
        <div className="mb-4">
          <Warning>
            {lastExport ? `Dernière sauvegarde il y a ${diffDays(dayOf(lastExport), dayOf())} jours.` : 'Tu n’as encore jamais sauvegardé tes objectifs.'}{' '}
            Tes données ne vivent que sur cet appareil.{' '}
            <Link to="/sauvegarde" className="font-medium underline">
              Sauvegarder
            </Link>
          </Warning>
        </div>
      )}

      {goals.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center">
          <p className="text-slate-300">Aucun objectif pour l’instant.</p>
          <Link to="/catalogue" className="mt-4 inline-block rounded-lg bg-sky-500 px-4 py-2 font-medium text-slate-950 hover:bg-sky-400">
            Choisir un objectif
          </Link>
        </div>
      ) : (
        <ul className="space-y-3">
          {goals.map((goal) => (
            <li key={goal.id}>
              <Link to={`/objectifs/${goal.id}`} className="block rounded-xl bg-slate-800 p-4 hover:bg-slate-700">
                <h2 className="font-semibold">{goal.title}</h2>
                <p className="mt-1 text-sm text-slate-400">
                  {goal.targetDate ? `${formatDay(goal.startDate)} → ${formatDay(goal.targetDate)}` : `Depuis le ${formatDay(goal.startDate)}`}
                  {stepCounts?.get(goal.id) !== undefined && ` · ${stepCounts.get(goal.id)} étapes`}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
