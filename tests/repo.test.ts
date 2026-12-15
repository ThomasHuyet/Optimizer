import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { openDb, type OptimizerDB } from '../src/tracking/db'
import { buildGoal } from '../src/tracking/launch'
import {
  createGoal,
  deleteGoal,
  exportBackup,
  goalWithSteps,
  importBackup,
  lastExportAt,
  listGoals,
  markExported,
  parseBackup,
  planImport,
} from '../src/tracking/repo'
import { filledForm, loadTemplate, NOW, validInput } from './helpers'

let db: OptimizerDB
let dbCount = 0

beforeEach(() => {
  db = openDb(`test-${++dbCount}`)
})
afterEach(async () => {
  await db.delete()
})

const newGoal = (templateId = 'piano-7j') => {
  const template = loadTemplate(templateId)
  return buildGoal(template, validInput(template, filledForm(template)), NOW)
}

describe('base locale', () => {
  it('crée un objectif avec toutes ses étapes', async () => {
    const built = newGoal()
    await createGoal(built, db)
    const saved = await goalWithSteps(built.goal.id, db)
    expect(saved?.goal).toEqual(built.goal)
    expect(saved?.steps).toHaveLength(built.steps.length)
  })

  it('refuse un objectif invalide sans rien écrire', async () => {
    const built = newGoal()
    built.steps[1] = { ...built.steps[1]!, title: '' }
    await expect(createGoal(built, db)).rejects.toThrow("rien n'a été enregistré")
    expect(await db.goals.count()).toBe(0)
    expect(await db.goalSteps.count()).toBe(0)
  })

  it('liste les objectifs du plus récent au plus ancien', async () => {
    const first = newGoal()
    const second = newGoal('emploi')
    second.goal.createdAt = '2026-12-16T09:00:00.000Z'
    await createGoal(first, db)
    await createGoal(second, db)
    expect((await listGoals(db)).map((g) => g.id)).toEqual([second.goal.id, first.goal.id])
  })

  it('supprime un objectif, ses étapes et son journal', async () => {
    const built = newGoal()
    const other = newGoal('emploi')
    await createGoal(built, db)
    await createGoal(other, db)
    const step = built.steps[0]!
    await db.logEntries.add({ id: crypto.randomUUID(), goalId: built.goal.id, stepId: step.id, at: NOW, type: 'check' })
    await deleteGoal(built.goal.id, db)
    expect(await db.goals.count()).toBe(1)
    expect(await db.goalSteps.where('goalId').equals(built.goal.id).count()).toBe(0)
    expect(await db.logEntries.count()).toBe(0)
    expect(await db.goalSteps.count()).toBe(other.steps.length)
  })
})

describe('sauvegarde', () => {
  it('export puis import sur un appareil vide : tout revient', async () => {
    const built = newGoal('city-trip')
    await createGoal(built, db)
    const text = JSON.stringify(await exportBackup(NOW, db))

    const other = openDb(`test-${++dbCount}`)
    const parsed = parseBackup(text)
    if (!parsed.ok) throw new Error(parsed.error)
    const plan = await importBackup(parsed.backup, other)
    expect(plan.added.map((g) => g.id)).toEqual([built.goal.id])
    expect(await goalWithSteps(built.goal.id, other)).toEqual(await goalWithSteps(built.goal.id, db))
    await other.delete()
  })

  it('import par fusion : un objectif déjà présent est gardé tel quel', async () => {
    const built = newGoal()
    await createGoal(built, db)
    const backup = await exportBackup(NOW, db)
    backup.goals[0] = { ...backup.goals[0]!, title: 'Titre modifié ailleurs' }
    const extra = newGoal('emploi')
    backup.goals.push(extra.goal)
    backup.goalSteps.push(...extra.steps)

    expect((await planImport(backup, db)).existing).toHaveLength(1)
    const plan = await importBackup(backup, db)
    expect(plan.added.map((g) => g.id)).toEqual([extra.goal.id])
    expect((await db.goals.get(built.goal.id))?.title).toBe(built.goal.title)
    expect(await db.goals.count()).toBe(2)
  })

  it('refuse un fichier qui n’est pas une sauvegarde', () => {
    expect(parseBackup('pas du json')).toMatchObject({ ok: false, error: expect.stringContaining('JSON') })
    expect(parseBackup('{"a":1}')).toMatchObject({ ok: false, error: expect.stringContaining('pas une sauvegarde') })
    expect(parseBackup('{"format":"optimizer-backup","version":1}')).toMatchObject({ ok: false, error: expect.stringContaining('invalide') })
  })

  it('garde la date du dernier export', async () => {
    expect(await lastExportAt(db)).toBeNull()
    await markExported(NOW, db)
    expect(await lastExportAt(db)).toBe(NOW)
  })
})
