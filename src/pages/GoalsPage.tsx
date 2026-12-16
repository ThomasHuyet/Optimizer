import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { Link } from 'react-router'
import { dayOf, diffDays, formatDay } from '../lib/days'
import { refreshGoals } from '../tracking/actions'
import { db } from '../tracking/db'
import { goalProgress } from '../tracking/progress'
import { lastExportAt, listGoals } from '../tracking/repo'
import { PageTitle, ProgressBar, Warning } from '../ui/components'

/** Délai d'effacement de Safari pour un site non installé : on rappelle de sauvegarder au même rythme. */
export const BACKUP_REMINDER_DAYS = 7

export function GoalsPage() {
  // useLiveQuery relit la base dès qu'elle change : la liste se met à jour toute seule.
  const goals = useLiveQuery(() => listGoals())
  const summaries = useLiveQuery(async () => {
    const [goalList, steps, entries] = await Promise.all([db.goals.toArray(), db.goalSteps.toArray(), db.logEntries.toArray()])
    const today = dayOf()
    return new Map(
      goalList.map((goal) => {
        const own = steps.filter((s) => s.goalId === goal.id)
        return [goal.id, { count: own.length, progress: goalProgress(goal, own, entries.filter((e) => e.goalId === goal.id), today) }]
      }),
    )
  })

  // Les attentes se terminent avec le temps : on les met à jour à l'ouverture.
  useEffect(() => {
    void refreshGoals()
  }, [])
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
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-semibold">{goal.title}</h2>
                  {goal.status === 'completed' && <span className="shrink-0 rounded-full bg-emerald-500/20 px-2 py-0.5 text-xs text-emerald-300">Terminé</span>}
                </div>
                <p className="mt-1 text-sm text-slate-400">
                  {goal.targetDate ? `${formatDay(goal.startDate)} → ${formatDay(goal.targetDate)}` : `Depuis le ${formatDay(goal.startDate)}`}
                  {summaries?.get(goal.id) && ` · ${summaries.get(goal.id)!.count} étapes · ${Math.round(summaries.get(goal.id)!.progress * 100)} %`}
                </p>
                {summaries?.get(goal.id) && (
                  <div className="mt-2">
                    <ProgressBar value={summaries.get(goal.id)!.progress} label={`Avancement de ${goal.title}`} />
                  </div>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
