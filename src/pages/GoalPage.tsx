import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { dayOf, formatDayLong } from '../lib/days'
import { lateStepIds, planSteps } from '../tracking/plan'
import { deleteGoal, goalWithSteps } from '../tracking/repo'
import type { GoalStep } from '../tracking/schema'
import { Button, Card, PageTitle, Warning } from '../ui/components'
import { describeStep, formatPlanned, KIND_LABELS, STATUS_LABELS } from '../ui/labels'
import { NotFoundPage } from './NotFoundPage'

const STATUS_STYLES: Record<GoalStep['status'], string> = {
  locked: 'bg-slate-700 text-slate-400',
  todo: 'bg-sky-500/20 text-sky-300',
  in_progress: 'bg-amber-500/20 text-amber-300',
  done: 'bg-emerald-500/20 text-emerald-300',
  skipped: 'bg-slate-700 text-slate-400',
}

export function GoalPage() {
  const { goalId = '' } = useParams()
  const navigate = useNavigate()
  const data = useLiveQuery(() => goalWithSteps(goalId), [goalId])
  const [confirming, setConfirming] = useState(false)

  if (data === undefined) return null
  if (data === null) return <NotFoundPage message="Cet objectif n’existe pas ou a été supprimé." />

  const { goal, steps } = data
  const plan = planSteps(goal, steps)
  const late = lateStepIds(goal, steps, dayOf())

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

      {late.size > 0 && (
        <div className="mb-4">
          <Warning>{late.size === 1 ? '1 étape est en retard.' : `${late.size} étapes sont en retard.`}</Warning>
        </div>
      )}

      <p className="mb-4 text-sm text-slate-500">Le suivi (cocher, sessions, mesures) arrive dans la prochaine version.</p>

      <div className="space-y-6">
        {[...phases.entries()].map(([order, phase]) => (
          <section key={order}>
            <h2 className="mb-2 font-semibold">{phase.title}</h2>
            <div className="space-y-2">
              {phase.steps.map((step) => {
                const detail = describeStep(step)
                return (
                  <Card key={step.id}>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-medium">
                        {step.title}
                        {step.id === goal.finalStepId && <span className="ml-2 text-xs text-sky-400">étape finale</span>}
                      </h3>
                      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[step.status]}`}>{STATUS_LABELS[step.status]}</span>
                    </div>
                    <p className="mt-1 text-sm text-slate-400">
                      {KIND_LABELS[step.kind]} · {formatPlanned(plan.get(step.id))}
                      {late.has(step.id) && <span className="ml-2 font-medium text-red-400">en retard</span>}
                    </p>
                    {detail && <p className="mt-1 text-sm text-slate-400">{detail}</p>}
                    {step.description && <p className="mt-2 text-sm text-slate-300">{step.description}</p>}
                    {step.kind === 'C' && step.config.items.length > 0 && (
                      <ul className="mt-2 list-disc pl-5 text-sm text-slate-300">
                        {step.config.items.map((item) => (
                          <li key={item.id}>{item.label}</li>
                        ))}
                      </ul>
                    )}
                  </Card>
                )
              })}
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
