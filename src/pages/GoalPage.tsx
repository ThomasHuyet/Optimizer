import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { dayOf, formatDayLong } from '../lib/days'
import { refreshGoals } from '../tracking/actions'
import { db } from '../tracking/db'
import { lateStepIds, planSteps } from '../tracking/plan'
import { goalProgress } from '../tracking/progress'
import { deleteGoal, goalWithSteps } from '../tracking/repo'
import type { GoalStep, LogEntry } from '../tracking/schema'
import { Button, PageTitle, ProgressBar, Warning } from '../ui/components'
import { formatInstant } from '../ui/labels'
import { StepCard } from './goal/StepCard'
import { NotFoundPage } from './NotFoundPage'

export function GoalPage() {
  const { goalId = '' } = useParams()
  const navigate = useNavigate()
  const data = useLiveQuery(() => goalWithSteps(goalId), [goalId])
  const entries = useLiveQuery(() => db.logEntries.where('goalId').equals(goalId).toArray(), [goalId])
  const [confirming, setConfirming] = useState(false)

  // Les attentes se terminent avec le temps : on les met à jour à l'ouverture.
  useEffect(() => {
    void refreshGoals()
  }, [goalId])

  if (data === undefined || entries === undefined) return null
  if (data === null) return <NotFoundPage message="Cet objectif n’existe pas ou a été supprimé." />

  const { goal, steps } = data
  const plan = planSteps(goal, steps)
  const today = dayOf()
  const late = lateStepIds(goal, steps, today)
  const progress = goalProgress(goal, steps, entries, today)
  const entriesOf = new Map<string, LogEntry[]>()
  for (const entry of entries) entriesOf.set(entry.stepId, [...(entriesOf.get(entry.stepId) ?? []), entry])

  // Phases recopiées à plat dans les étapes : on les regroupe pour l'affichage.
  const phases = new Map<number, { title: string; steps: GoalStep[] }>()
  for (const step of steps) {
    const phase = phases.get(step.phaseOrder) ?? { title: step.phaseTitle, steps: [] }
    phase.steps.push(step)
    phases.set(step.phaseOrder, phase)
  }

  const onDelete = async () => {
    await deleteGoal(goal.id)
    navigate('/', { replace: true })
  }

  return (
    <>
      <Link to="/" className="text-sm text-sky-400 hover:underline">
        ← Mes objectifs
      </Link>
      <div className="mt-3">
        <PageTitle
          subtitle={
            goal.targetDate
              ? `Du ${formatDayLong(goal.startDate)} au ${formatDayLong(goal.targetDate)}`
              : `Commencé le ${formatDayLong(goal.startDate)}`
          }
        >
          {goal.title}
        </PageTitle>
      </div>

      {goal.status === 'completed' && goal.completedAt && (
        <p className="mb-4 rounded-lg border border-emerald-500/60 bg-emerald-500/10 px-3 py-2 font-medium text-emerald-200">
          Objectif atteint le {formatInstant(goal.completedAt)}
        </p>
      )}

      <div className="mb-4 space-y-1">
        <div className="flex justify-between text-sm text-slate-400">
          <span>Avancement</span>
          <span>{Math.round(progress * 100)} %</span>
        </div>
        <ProgressBar value={progress} label="Avancement de l’objectif" />
      </div>

      {late.size > 0 && (
        <div className="mb-4">
          <Warning>{late.size === 1 ? '1 étape est en retard.' : `${late.size} étapes sont en retard.`}</Warning>
        </div>
      )}

      <div className="space-y-6">
        {[...phases.entries()].map(([order, phase]) => (
          <section key={order}>
            <h2 className="mb-2 font-semibold">{phase.title}</h2>
            <div className="space-y-2">
              {phase.steps.map((step) => (
                <StepCard
                  key={step.id}
                  goal={goal}
                  steps={steps}
                  step={step}
                  entries={entriesOf.get(step.id) ?? []}
                  planned={plan.get(step.id)}
                  late={late.has(step.id)}
                  today={today}
                />
              ))}
            </div>
          </section>
        ))}
      </div>

      <div className="mt-10 border-t border-slate-800 pt-6">
        {confirming ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">Supprimer définitivement cet objectif, ses étapes et son historique ?</p>
            <div className="flex gap-3">
              <Button variant="secondary" onClick={() => setConfirming(false)}>
                Annuler
              </Button>
              <Button variant="danger" onClick={onDelete}>
                Supprimer
              </Button>
            </div>
          </div>
        ) : (
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Supprimer l’objectif
          </Button>
        )}
      </div>
    </>
  )
}
