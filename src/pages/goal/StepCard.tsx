import { useState, type ReactNode } from 'react'
import { formatDay, type Day } from '../../lib/days'
import {
  addChecklistItem,
  addEntry,
  cancelEntry,
  isUserItem,
  ITEM_LABEL_MAX,
  NOTE_MAX,
  removeChecklistItem,
  setMeasureTarget,
  TrackingError,
  unskipStep,
} from '../../tracking/actions'
import type { PlannedDates } from '../../tracking/plan'
import {
  cancelledIds,
  checkedItems,
  checklistNeed,
  earliestEntryDay,
  measureBaseline,
  measures,
  sessionPace,
  stepState,
  waitEnd,
} from '../../tracking/progress'
import type { Goal, GoalStep, LogEntry } from '../../tracking/schema'
import { Button, Card, inputClass, ProgressBar } from '../../ui/components'
import { describeEntry, describeStep, formatInstant, formatMeasure, formatPace, formatPlanned, KIND_LABELS, STATUS_LABELS } from '../../ui/labels'

const STATUS_STYLES: Record<GoalStep['status'], string> = {
  locked: 'bg-slate-700 text-slate-400',
  todo: 'bg-sky-500/20 text-sky-300',
  in_progress: 'bg-amber-500/20 text-amber-300',
  done: 'bg-emerald-500/20 text-emerald-300',
  skipped: 'bg-slate-700 text-slate-400',
}

const HISTORY_SIZE = 10
const smallInput = `${inputClass} py-2.5`

export interface StepCardProps {
  goal: Goal
  steps: GoalStep[]
  step: GoalStep
  /** Entrées de cette étape, annulations comprises. */
  entries: LogEntry[]
  planned: PlannedDates | undefined
  late: boolean
  today: Day
}

/** Carte d'une étape : état, actions selon le kind, note, saut, historique. */
export function StepCard({ goal, steps, step, entries, planned, late, today }: StepCardProps) {
  const unlocked = step.status !== 'locked'
  // Ouverte par défaut tant qu'il y a à faire ; un choix de l'utilisateur (ou une action) l'emporte,
  // pour qu'une carte ne se replie pas sous son doigt quand l'étape se termine.
  const [toggled, setToggled] = useState<boolean | null>(null)
  const open = toggled ?? (step.status === 'todo' || step.status === 'in_progress')
  const [error, setError] = useState<string | null>(null)

  /** Lance une action ; une erreur de saisie s'affiche sur la carte. */
  const run = async (action: () => Promise<void>) => {
    setError(null)
    setToggled(true)
    try {
      await action()
    } catch (e) {
      setError(e instanceof TrackingError ? e.message : `Erreur inattendue : ${(e as Error).message}`)
    }
  }

  const isFinal = step.id === goal.finalStepId
  const state = stepState(goal, step, entries, today)
  const detail = describeStep(step)

  return (
    <Card>
      <button type="button" className="flex w-full items-start justify-between gap-3 text-left" onClick={() => setToggled(!open)} aria-expanded={open}>
        <h3 className="font-medium">
          {step.title}
          {isFinal && <span className="ml-2 text-xs text-sky-400">étape finale</span>}
        </h3>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${STATUS_STYLES[step.status]}`}>{STATUS_LABELS[step.status]}</span>
      </button>
      <p className="mt-1 text-sm text-slate-400">
        {KIND_LABELS[step.kind]} · {formatPlanned(planned)}
        {late && <span className="ml-2 font-medium text-red-400">en retard</span>}
      </p>
      {detail && <p className="mt-1 text-sm text-slate-400">{detail}</p>}
      {unlocked && step.kind !== 'S' && step.status !== 'skipped' && (
        <div className="mt-2">
          <ProgressBar value={step.status === 'done' ? 1 : state.progress} label={`Avancement de ${step.title}`} />
        </div>
      )}

      {open && (
        <div className="mt-3 space-y-4">
          {step.description && <p className="text-sm text-slate-300">{step.description}</p>}
          {!unlocked && <p className="text-sm text-slate-500">Se débloque quand les étapes dont elle dépend sont faites ou sautées.</p>}

          {unlocked && step.status !== 'skipped' && <KindActions {...{ goal, steps, step, entries, today, run }} />}
          {error && <p className="text-sm text-red-400">{error}</p>}
          {unlocked && (
            <div className="flex flex-wrap items-start gap-x-6 gap-y-2 [&>.space-y-2]:w-full">
              <NoteForm step={step} run={run} />
              <SkipControl step={step} isFinal={isFinal} run={run} />
            </div>
          )}
          {entries.length > 0 && <History step={step} entries={entries} run={run} />}
        </div>
      )}
    </Card>
  )
}

type Run = (action: () => Promise<void>) => Promise<void>

function KindActions({ goal, steps, step, entries, today, run }: Omit<StepCardProps, 'planned' | 'late'> & { run: Run }) {
  switch (step.kind) {
    case 'S':
      return <CheckAction goal={goal} step={step} today={today} run={run} />
    case 'C':
      return <ChecklistActions step={step} entries={entries} run={run} />
    case 'R': {
      const sessions = entries.filter((e) => e.type === 'session' && !cancelledIds(entries).has(e.id)).length
      const pace = sessionPace(goal, steps, step, entries, today)
      return (
        <div className="space-y-3">
          <p className="text-sm text-slate-300">
            {sessions} / {step.config.targetSessions} sessions{pace !== undefined && ` · ${formatPace(pace)}`}
          </p>
          <SessionForm goal={goal} step={step} today={today} run={run} />
        </div>
      )
    }
    case 'M':
      return <MeasureActions goal={goal} step={step} entries={entries} today={today} run={run} />
    case 'W': {
      const end = waitEnd(goal, step)
      if (!end) return null
      return (
        <p className="text-sm text-slate-300">
          {step.status === 'done' ? `Terminée le ${formatDay(end)}.` : `Encore ${Math.max(0, daysBetween(today, end))} jours · fin le ${formatDay(end)}. Elle se termine toute seule.`}
        </p>
      )
    }
  }
}

const daysBetween = (from: Day, to: Day) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)

/** Choix du jour d'une action : aujourd'hui par défaut, jamais dans le futur ni avant le déblocage (décision 3). */
function DayInput({ goal, step, today, value, onChange }: { goal: Goal; step: GoalStep; today: Day; value: Day; onChange: (day: Day) => void }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-400">Jour</span>
      <input className={smallInput} type="date" min={earliestEntryDay(goal, step)} max={today} value={value} onChange={(e) => onChange(e.target.value)} />
    </label>
  )
}

function CheckAction({ goal, step, today, run }: { goal: Goal; step: GoalStep; today: Day; run: Run }) {
  const [day, setDay] = useState(today)
  if (step.status === 'done') {
    return (
      <Button variant="secondary" className="min-h-11" onClick={() => run(() => addEntry(step.id, { type: 'uncheck' }))}>
        ✓ Faite — décocher
      </Button>
    )
  }
  return (
    <div className="flex items-end gap-3">
      <div className="flex-1">
        <DayInput goal={goal} step={step} today={today} value={day} onChange={setDay} />
      </div>
      <Button className="min-h-11" onClick={() => run(() => addEntry(step.id, { type: 'check', day }))}>
        Marquer faite
      </Button>
    </div>
  )
}

function SessionForm({ goal, step, today, run }: { goal: Goal; step: GoalStep; today: Day; run: Run }) {
  const [day, setDay] = useState(today)
  const [minutes, setMinutes] = useState('')
  const submit = () =>
    run(async () => {
      const value = minutes.trim() === '' ? undefined : Number(minutes)
      await addEntry(step.id, { type: 'session', day, minutes: value })
      setMinutes('')
    })
  return (
    <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
      <DayInput goal={goal} step={step} today={today} value={day} onChange={setDay} />
      <label className="block">
        <span className="mb-1 block text-xs text-slate-400">Minutes (facultatif)</span>
        <input className={smallInput} inputMode="numeric" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
      </label>
      <Button className="col-span-2 min-h-11 sm:col-span-1" onClick={submit}>
        + Session
      </Button>
    </div>
  )
}

function ChecklistActions({ step, entries, run }: { step: Extract<GoalStep, { kind: 'C' }>; entries: LogEntry[]; run: Run }) {
  const [label, setLabel] = useState('')
  const checked = checkedItems(step, entries)
  const need = checklistNeed(step)
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        {checked.size} / {need} cochés
        {need === 0 && ' · ajoute au moins un item pour pouvoir terminer cette étape'}
      </p>
      <ul className="space-y-1">
        {step.config.items.map((item) => {
          const isChecked = checked.has(item.id)
          return (
            <li key={item.id} className="flex items-center gap-2">
              <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-slate-700/50">
                <input
                  type="checkbox"
                  className="size-5 accent-sky-400"
                  checked={isChecked}
                  onChange={() => run(() => addEntry(step.id, { type: isChecked ? 'item_uncheck' : 'item_check', itemId: item.id }))}
                />
                <span className={`text-sm ${isChecked ? 'text-slate-400 line-through' : 'text-slate-200'}`}>{item.label}</span>
              </label>
              {isUserItem(item.id) && (
                <button type="button" className="min-h-11 px-2 text-xs text-slate-400 hover:text-red-400" onClick={() => run(() => removeChecklistItem(step.id, item.id))}>
                  Retirer
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {step.config.userItems && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void run(async () => {
              await addChecklistItem(step.id, label)
              setLabel('')
            })
          }}
        >
          <input className={smallInput} maxLength={ITEM_LABEL_MAX} placeholder="Nouvel item" value={label} onChange={(e) => setLabel(e.target.value)} />
          <Button type="submit" variant="secondary" className="min-h-11 shrink-0">
            Ajouter
          </Button>
        </form>
      )}
    </div>
  )
}

/** Convertit une saisie de mesure : virgule acceptée, ou valeur de la liste. */
function parseValue(step: Extract<GoalStep, { kind: 'M' }>, raw: string): number | string {
  if (step.config.scale.type === 'ordinal') return raw
  const text = raw.trim()
  return text === '' ? Number.NaN : Number(text.replace(',', '.'))
}

function ValueInput({ step, value, onChange, label }: { step: Extract<GoalStep, { kind: 'M' }>; value: string; onChange: (v: string) => void; label: string }) {
  const { scale } = step.config
  return (
    <label className="block">
      <span className="mb-1 block text-xs text-slate-400">{label}</span>
      {scale.type === 'ordinal' ? (
        <select className={smallInput} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choisir…</option>
          {scale.values.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      ) : (
        <input className={smallInput} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}

function MeasureActions({ goal, step, entries, today, run }: { goal: Goal; step: Extract<GoalStep, { kind: 'M' }>; entries: LogEntry[]; today: Day; run: Run }) {
  const [day, setDay] = useState(today)
  const [value, setValue] = useState('')
  const [target, setTarget] = useState('')
  const { unit } = step.config
  const baseline = measureBaseline(step, entries)
  const last = measures(entries).at(-1)
  const show = (v: number | string | null | undefined, empty: string) => (v === null || v === undefined ? empty : formatMeasure(v, unit))

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-300">
        Départ {show(baseline, 'à mesurer')} · Dernière {show(last?.value, '—')} · Cible {show(step.config.target, 'à fixer')}
      </p>
      {step.config.target === null && (
        <Row>
          <ValueInput step={step} value={target} onChange={setTarget} label="Cible" />
          <Button variant="secondary" className="min-h-11" onClick={() => run(() => setMeasureTarget(step.id, parseValue(step, target)))}>
            Fixer la cible
          </Button>
        </Row>
      )}
      <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <DayInput goal={goal} step={step} today={today} value={day} onChange={setDay} />
        <ValueInput step={step} value={value} onChange={setValue} label={unit ? `${step.config.metric} (${unit})` : step.config.metric} />
        <Button
          className="col-span-2 min-h-11 sm:col-span-1"
          onClick={() =>
            run(async () => {
              await addEntry(step.id, { type: 'measure', day, value: parseValue(step, value) })
              setValue('')
            })
          }
        >
          Nouvelle mesure
        </Button>
      </div>
    </div>
  )
}

function Row({ children }: { children: ReactNode }) {
  return <div className="flex items-end gap-3 [&>*:first-child]:flex-1">{children}</div>
}

/** Note libre ; la question de note de l'étape s'affiche dès qu'elle est faite. */
function NoteForm({ step, run }: { step: GoalStep; run: Run }) {
  const prompted = step.status === 'done' && step.notePrompt
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  if (!open && !prompted) {
    return (
      <button type="button" className="min-h-11 text-sm text-sky-400 hover:underline" onClick={() => setOpen(true)}>
        + Ajouter une note
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <label className="block">
        <span className="mb-1 block text-sm text-slate-300">{prompted ? step.notePrompt : 'Note'}</span>
        <textarea className={inputClass} rows={2} maxLength={NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <Button
        variant="secondary"
        className="min-h-11"
        onClick={() =>
          run(async () => {
            await addEntry(step.id, { type: 'note', text })
            setText('')
            setOpen(false)
          })
        }
      >
        Enregistrer la note
      </Button>
    </div>
  )
}

function SkipControl({ step, isFinal, run }: { step: GoalStep; isFinal: boolean; run: Run }) {
  const [confirming, setConfirming] = useState(false)
  if (step.status === 'skipped') {
    return (
      <Button variant="secondary" className="min-h-11" onClick={() => run(() => unskipStep(step.id))}>
        Ne plus sauter
      </Button>
    )
  }
  if (step.mandatory || isFinal || step.status === 'done') return null
  if (!confirming) {
    return (
      <button type="button" className="min-h-11 text-sm text-slate-400 hover:text-slate-200" onClick={() => setConfirming(true)}>
        Sauter cette étape
      </button>
    )
  }
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-300">Sauter cette étape ? Elle comptera comme terminée pour débloquer la suite.</p>
      <div className="flex gap-3">
        <Button variant="secondary" className="min-h-11" onClick={() => setConfirming(false)}>
          Non
        </Button>
        <Button className="min-h-11" onClick={() => run(async () => { await addEntry(step.id, { type: 'skip' }); setConfirming(false) })}>
          Sauter
        </Button>
      </div>
    </div>
  )
}

/** Historique de l'étape, le plus récent en haut ; une entrée annulée reste visible, barrée. */
function History({ step, entries, run }: { step: GoalStep; entries: LogEntry[]; run: Run }) {
  const [all, setAll] = useState(false)
  const cancelled = cancelledIds(entries)
  const cancelAt = new Map(entries.filter((e) => e.type === 'cancel').map((e) => [e.cancelsId, e.at]))
  const shown = entries
    .filter((e) => e.type !== 'cancel')
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0))
  const visible = all ? shown : shown.slice(0, HISTORY_SIZE)

  return (
    <details className="text-sm">
      <summary className="min-h-11 cursor-pointer py-2 text-slate-400">Historique ({shown.length})</summary>
      <ul className="mt-1 space-y-1">
        {visible.map((entry) => {
          const isCancelled = cancelled.has(entry.id)
          return (
            <li key={entry.id} className="flex items-center justify-between gap-3">
              <span className={isCancelled ? 'text-slate-500 line-through' : 'text-slate-300'}>
                {formatInstant(entry.at)} · {describeEntry(entry, step)}
                {isCancelled && <span className="ml-1 no-underline">(annulée le {formatInstant(cancelAt.get(entry.id)!)})</span>}
              </span>
              {!isCancelled && (
                <button type="button" className="min-h-11 shrink-0 px-2 text-xs text-sky-400 hover:underline" onClick={() => run(() => cancelEntry(entry.id))}>
                  Annuler
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {!all && shown.length > HISTORY_SIZE && (
        <button type="button" className="mt-1 min-h-11 text-sky-400 hover:underline" onClick={() => setAll(true)}>
          Voir tout
        </button>
      )}
    </details>
  )
}
