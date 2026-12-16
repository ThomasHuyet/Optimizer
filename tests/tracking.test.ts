import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  addChecklistItem,
  addEntry,
  cancelEntry,
  type Clock,
  refreshGoals,
  removeChecklistItem,
  setMeasureTarget,
  unskipStep,
} from '../src/tracking/actions'
import { openDb, type OptimizerDB } from '../src/tracking/db'
import { buildGoal } from '../src/tracking/launch'
import { goalProgress, recompute, sessionPace, stepState } from '../src/tracking/progress'
import { createGoal } from '../src/tracking/repo'
import type { GoalStep } from '../src/tracking/schema'
import { filledForm, loadTemplate, NOW, sequentialIds, validInput } from './helpers'

let db: OptimizerDB
let dbCount = 0

beforeEach(() => {
  db = openDb(`tracking-${++dbCount}`)
})
afterEach(async () => {
  await db.delete()
})

/** Horloge de test : instant fixe, UUID prévisibles distincts de ceux du lancement. */
let entryCount = 0
const at = (instant: string): Clock => ({
  now: new Date(instant),
  newId: () => `00000000-0000-4000-9000-${String(++entryCount).padStart(12, '0')}`,
})

async function launch(templateId: string, patch: Parameters<typeof filledForm>[2] = {}) {
  const template = loadTemplate(templateId)
  const built = buildGoal(template, validInput(template, filledForm(template, '2026-12-15', patch)), NOW, sequentialIds())
  await createGoal(built, db)
  return built
}

async function load(goalId: string) {
  const goal = (await db.goals.get(goalId))!
  const steps = await db.goalSteps.where('goalId').equals(goalId).toArray()
  const entries = await db.logEntries.where('goalId').equals(goalId).toArray()
  const bySource = (source: string) => steps.find((s) => s.sourceStepId === source)!
  return { goal, steps, entries, bySource }
}

const idOf = (steps: GoalStep[], source: string) => steps.find((s) => s.sourceStepId === source)!.id

describe('piano en 7 jours', () => {
  it('coche, sessions, déblocage en cascade, puis annulation', async () => {
    const { goal, steps } = await launch('piano-7j')
    await addEntry(idOf(steps, 'reperer'), { type: 'check' }, db, at('2026-12-16T18:00:00.000Z'))
    let state = await load(goal.id)
    expect(state.bySource('reperer').status).toBe('done')
    expect(state.bySource('reperer').completedAt).toBe('2026-12-16T18:00:00.000Z')
    expect(state.bySource('melodie').status).toBe('todo')
    expect(state.bySource('melodie').unlockedAt).toBe('2026-12-16T18:00:00.000Z')

    await addEntry(idOf(steps, 'melodie'), { type: 'session', minutes: 15 }, db, at('2026-12-17T08:30:00.000Z'))
    state = await load(goal.id)
    expect(state.bySource('melodie').status).toBe('in_progress')
    await addEntry(idOf(steps, 'melodie'), { type: 'session' }, db, at('2026-12-17T20:10:00.000Z'))
    state = await load(goal.id)
    expect(state.bySource('melodie').status).toBe('done')
    expect(state.bySource('melodie').completedAt).toBe('2026-12-17T20:10:00.000Z')
    expect(state.bySource('accompagnement').status).toBe('todo')

    // Une session annulée : l'étape repasse en cours, la suivante reste débloquée.
    const session = state.entries.find((e) => e.type === 'session')!
    await cancelEntry(session.id, db, at('2026-12-17T21:00:00.000Z'))
    state = await load(goal.id)
    expect(state.bySource('melodie').status).toBe('in_progress')
    expect(state.bySource('melodie').completedAt).toBeUndefined()
    expect(state.bySource('accompagnement').status).toBe('todo')
    await expect(cancelEntry(session.id, db, at('2026-12-17T21:01:00.000Z'))).rejects.toThrow('déjà annulée')
  })

  it('une coche datée d’hier termine l’étape hier', async () => {
    const { goal, steps } = await launch('piano-7j')
    await addEntry(idOf(steps, 'reperer'), { type: 'check', day: '2026-12-16' }, db, at('2026-12-17T10:00:00.000Z'))
    const { bySource } = await load(goal.id)
    expect(bySource('reperer').completedAt?.slice(0, 10)).toBe('2026-12-16')
    expect(bySource('melodie').unlockedAt).toBe(bySource('reperer').completedAt)
  })

  it('refuse une étape verrouillée, une date future ou avant le déblocage', async () => {
    const { steps } = await launch('piano-7j')
    const clock = at('2026-12-16T10:00:00.000Z')
    await expect(addEntry(idOf(steps, 'melodie'), { type: 'session' }, db, clock)).rejects.toThrow('verrouillée')
    await expect(addEntry(idOf(steps, 'reperer'), { type: 'check', day: '2026-12-17' }, db, clock)).rejects.toThrow('futur')
    await expect(addEntry(idOf(steps, 'reperer'), { type: 'check', day: '2026-12-14' }, db, clock)).rejects.toThrow('avant le déblocage')
  })

  it('sauter puis ne plus sauter ; l’étape finale ne se saute pas', async () => {
    const { goal, steps } = await launch('piano-7j')
    const clock = at('2026-12-16T10:00:00.000Z')
    await addEntry(idOf(steps, 'reperer'), { type: 'skip' }, db, clock)
    let state = await load(goal.id)
    expect(state.bySource('reperer').status).toBe('skipped')
    expect(state.bySource('melodie').status).toBe('todo')

    await unskipStep(idOf(steps, 'reperer'), db, clock)
    state = await load(goal.id)
    expect(state.bySource('reperer').status).toBe('todo')
    expect(state.bySource('melodie').status).toBe('todo')
    await expect(addEntry(goal.finalStepId, { type: 'skip' }, db, clock)).rejects.toThrow('ne peut pas être sautée')
  })

  it('termine l’objectif avec l’étape finale, et le rouvre si on la décoche', async () => {
    const { goal, steps } = await launch('piano-7j')
    const clock = at('2026-12-20T10:00:00.000Z')
    for (const source of ['reperer', 'melodie', 'accompagnement', 'assembler', 'tempo']) await addEntry(idOf(steps, source), { type: 'skip' }, db, clock)
    await addEntry(goal.finalStepId, { type: 'check' }, db, clock)
    let state = await load(goal.id)
    expect(state.goal.status).toBe('completed')
    expect(state.goal.completedAt).toBe('2026-12-20T10:00:00.000Z')

    await addEntry(goal.finalStepId, { type: 'uncheck' }, db, at('2026-12-20T10:05:00.000Z'))
    state = await load(goal.id)
    expect(state.goal.status).toBe('active')
    expect(state.goal.completedAt).toBeUndefined()
    expect(state.bySource('jouer').status).toBe('todo')
  })

  it('une note seule ne fait pas démarrer l’étape', async () => {
    const { goal, steps } = await launch('piano-7j')
    await addEntry(idOf(steps, 'reperer'), { type: 'note', text: '  Main droite en place  ' }, db, at('2026-12-16T10:00:00.000Z'))
    const { bySource, entries } = await load(goal.id)
    expect(bySource('reperer').status).toBe('todo')
    expect(entries[0]?.text).toBe('Main droite en place')
  })
})

describe('bière : attentes, mesure à cible vide', () => {
  async function brew() {
    const built = await launch('biere')
    const { steps } = built
    const materiel = steps.find((s) => s.sourceStepId === 'materiel')!
    if (materiel.kind !== 'C') throw new Error('checklist attendue')
    const clock = at('2026-12-16T10:00:00.000Z')
    for (const item of materiel.config.items) await addEntry(materiel.id, { type: 'item_check', itemId: item.id }, db, clock)
    await addEntry(idOf(steps, 'desinfecter'), { type: 'check' }, db, clock)
    await addEntry(idOf(steps, 'brasser'), { type: 'check' }, db, clock)
    return built
  }

  it('l’attente démarre au brassage et se termine seule 14 jours après', async () => {
    const { goal } = await brew()
    let state = await load(goal.id)
    expect(state.bySource('fermentation').status).toBe('in_progress')
    expect(state.bySource('fermentation').unlockedAt).toBe('2026-12-16T10:00:00.000Z')

    await refreshGoals(db, new Date('2026-12-29T12:00:00.000Z'))
    expect((await load(goal.id)).bySource('fermentation').status).toBe('in_progress')

    await refreshGoals(db, new Date('2026-12-30T12:00:00.000Z'))
    state = await load(goal.id)
    expect(state.bySource('fermentation').status).toBe('done')
    expect(state.bySource('densite').status).toBe('todo')
  })

  it('cible vide : jamais faite ; la première mesure sert de départ ; la cible se fixe sous le départ', async () => {
    const { goal } = await brew()
    await refreshGoals(db, new Date('2026-12-30T12:00:00.000Z'))
    const densite = (await load(goal.id)).bySource('densite')
    const clock = at('2026-12-30T12:00:00.000Z')

    await addEntry(densite.id, { type: 'measure', value: 1.05 }, db, clock)
    await addEntry(densite.id, { type: 'measure', value: 1.01 }, db, at('2026-12-30T13:00:00.000Z'))
    expect((await load(goal.id)).bySource('densite').status).toBe('in_progress')

    await expect(setMeasureTarget(densite.id, 1.06, db, clock)).rejects.toThrow('sous le départ')
    await setMeasureTarget(densite.id, 1.01, db, clock)
    const state = await load(goal.id)
    expect(state.bySource('densite').status).toBe('done')
    expect(state.bySource('densite').completedAt).toBe('2026-12-30T13:00:00.000Z')
    await expect(setMeasureTarget(densite.id, 1.0, db, clock)).rejects.toThrow('déjà fixée')
  })
})

describe('checklists', () => {
  it('city trip : un item ajouté pendant le suivi, coché puis retiré', async () => {
    const { goal, steps } = await launch('city-trip', { targetDate: '2027-02-15' })
    const clock = at('2026-12-16T10:00:00.000Z')
    for (const source of ['cadrer', 'transport', 'logement']) await addEntry(idOf(steps, source), { type: 'check' }, db, clock)
    const id = idOf(steps, 'reserver-tot')
    expect((await load(goal.id)).bySource('reserver-tot').status).toBe('todo')

    await addChecklistItem(id, 'Musée', db, clock)
    let step = (await load(goal.id)).bySource('reserver-tot')
    if (step.kind !== 'C') throw new Error('checklist attendue')
    const item = step.config.items[0]!
    expect(item.id).toMatch(/^u-/)
    await addEntry(id, { type: 'item_check', itemId: item.id }, db, clock)
    expect((await load(goal.id)).bySource('reserver-tot').status).toBe('done')

    // Seuil « tous » sans aucun item : plus terminée (extension E2).
    await removeChecklistItem(id, item.id, db, clock)
    step = (await load(goal.id)).bySource('reserver-tot')
    expect(step.status).toBe('in_progress')
    await expect(removeChecklistItem(idOf(steps, 'documents'), 'identite', db, clock)).rejects.toThrow('Seuls tes items')
  })

  it('décocher un item fait repasser sous le seuil', async () => {
    const { goal, steps } = await launch('biere')
    const materiel = steps.find((s) => s.sourceStepId === 'materiel')!
    if (materiel.kind !== 'C') throw new Error('checklist attendue')
    const clock = at('2026-12-16T10:00:00.000Z')
    for (const item of materiel.config.items) await addEntry(materiel.id, { type: 'item_check', itemId: item.id }, db, clock)
    expect((await load(goal.id)).bySource('materiel').status).toBe('done')
    await addEntry(materiel.id, { type: 'item_uncheck', itemId: materiel.config.items[0]!.id }, db, at('2026-12-16T11:00:00.000Z'))
    const state = await load(goal.id)
    expect(state.bySource('materiel').status).toBe('in_progress')
    expect(state.bySource('desinfecter').status).toBe('todo')
  })
})

describe('mesures', () => {
  it('langue : échelle de niveaux, avancement en rang', async () => {
    const { goal, steps } = await launch('langue-palier', { params: { langue: 'Italien', niveauDepart: 'A2', niveauCible: 'B2', minutes: '20' } })
    const step = { ...steps.find((s) => s.sourceStepId === 'test-final')!, status: 'todo' as const }
    const entry = (value: string, instant: string) => ({ id: crypto.randomUUID(), goalId: goal.id, stepId: step.id, at: instant, type: 'measure' as const, value })
    const b1 = stepState(goal, step, [entry('B1', '2027-06-01T10:00:00.000Z')], '2027-06-01')
    expect(b1.done).toBe(false)
    expect(b1.progress).toBeCloseTo(0.5)
    expect(stepState(goal, step, [entry('B1', '2027-06-01T10:00:00.000Z'), entry('B2', '2027-06-02T10:00:00.000Z')], '2027-06-02').done).toBe(true)
  })

  it('handstand : sens montant, la dernière mesure compte', async () => {
    const { goal, steps } = await launch('handstand')
    const id = idOf(steps, 'hollow')
    await addEntry(id, { type: 'measure', value: 32 }, db, at('2026-12-16T10:00:00.000Z'))
    expect((await load(goal.id)).bySource('hollow').status).toBe('done')
    // Une mesure de plus sur une étape faite reste possible (extension E9).
    await addEntry(id, { type: 'measure', value: 31 }, db, at('2026-12-17T10:00:00.000Z'))
    expect((await load(goal.id)).bySource('hollow').status).toBe('done')
    await addEntry(id, { type: 'measure', value: 20 }, db, at('2026-12-18T10:00:00.000Z'))
    expect((await load(goal.id)).bySource('hollow').status).toBe('in_progress')
    await expect(addEntry(id, { type: 'measure', value: -1 }, db, at('2026-12-18T10:00:00.000Z'))).rejects.toThrow('positif')
  })
})

describe('rythme et avancement', () => {
  it('handstand mobilité : 3 par semaine, 2 sessions en 5 jours = dans les temps', async () => {
    const { goal, steps } = await launch('handstand')
    const id = idOf(steps, 'mobilite')
    await addEntry(id, { type: 'session', day: '2026-12-15' }, db, at('2026-12-19T10:00:00.000Z'))
    await addEntry(id, { type: 'session', day: '2026-12-17' }, db, at('2026-12-19T10:00:00.000Z'))
    const state = await load(goal.id)
    const step = state.bySource('mobilite')
    // 5 jours écoulés × 3 / 7 = 2,1 → 2 attendues.
    expect(sessionPace(state.goal, state.steps, step, state.entries.filter((e) => e.stepId === id), '2026-12-19')).toBe(0)
    expect(sessionPace(state.goal, state.steps, step, [], '2026-12-21')).toBe(-3)
  })

  it('avancement de l’objectif : moyenne des étapes non sautées', async () => {
    const { goal, steps } = await launch('piano-7j')
    await addEntry(idOf(steps, 'reperer'), { type: 'skip' }, db, at('2026-12-16T10:00:00.000Z'))
    await addEntry(idOf(steps, 'melodie'), { type: 'session' }, db, at('2026-12-16T11:00:00.000Z'))
    const state = await load(goal.id)
    // 5 étapes comptées ; la mélodie à 1/2.
    expect(goalProgress(state.goal, state.steps, state.entries, '2026-12-16')).toBeCloseTo(0.5 / 5)
  })
})

describe('rejouer le journal', () => {
  it('redonne les statuts stockés, depuis l’état du lancement', async () => {
    const built = await launch('piano-7j')
    const ids = built.steps
    await addEntry(idOf(ids, 'reperer'), { type: 'check', day: '2026-12-15' }, db, at('2026-12-16T10:00:00.000Z'))
    await addEntry(idOf(ids, 'melodie'), { type: 'session' }, db, at('2026-12-16T11:00:00.000Z'))
    await addEntry(idOf(ids, 'melodie'), { type: 'session' }, db, at('2026-12-16T12:00:00.000Z'))
    await addEntry(idOf(ids, 'accompagnement'), { type: 'skip' }, db, at('2026-12-16T13:00:00.000Z'))
    const state = await load(built.goal.id)

    expect(recompute(state.goal, state.steps, state.entries, '2026-12-16').changedSteps).toEqual([])
    const replay = recompute(built.goal, built.steps, state.entries, '2026-12-16')
    const byId = (steps: GoalStep[]) => Object.fromEntries(steps.map((s) => [s.id, [s.status, s.completedAt, s.unlockedAt]]))
    expect(byId(replay.steps)).toEqual(byId(state.steps))
  })
})
