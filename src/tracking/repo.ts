/**
 * Lectures et écritures en base. Chaque écriture qui touche plusieurs tables
 * passe par une transaction : soit tout est enregistré, soit rien.
 */
import { z } from 'zod'
import { db as defaultDb, type OptimizerDB } from './db'
import type { BuiltGoal } from './launch'
import { Backup, BACKUP_FORMAT, Goal, GoalStep } from './schema'

const LAST_EXPORT = 'lastExportAt'

/** Message lisible à partir d'une erreur Zod : « goals.0.title : ... ». */
function describe(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.map(String).join('.') || '(racine)'} : ${issue.message}`)
    .join(' ; ')
}

/**
 * Enregistre un objectif tout juste construit. Le résultat est vérifié par les
 * schémas avant l'écriture : un bug de construction devient une erreur visible,
 * pas une donnée corrompue.
 */
export async function createGoal({ goal, steps }: BuiltGoal, db: OptimizerDB = defaultDb): Promise<void> {
  const checked = z.object({ goal: Goal, steps: z.array(GoalStep) }).safeParse({ goal, steps })
  if (!checked.success) throw new Error(`Objectif invalide, rien n'a été enregistré. ${describe(checked.error)}`)

  await db.transaction('rw', db.goals, db.goalSteps, async () => {
    await db.goals.add(goal)
    await db.goalSteps.bulkAdd(steps)
  })
}

/** Supprime un objectif, ses étapes et son journal. */
export async function deleteGoal(goalId: string, db: OptimizerDB = defaultDb): Promise<void> {
  await db.transaction('rw', db.goals, db.goalSteps, db.logEntries, async () => {
    await db.logEntries.where('goalId').equals(goalId).delete()
    await db.goalSteps.where('goalId').equals(goalId).delete()
    await db.goals.delete(goalId)
  })
}

/** Objectifs du plus récent au plus ancien. */
export function listGoals(db: OptimizerDB = defaultDb): Promise<Goal[]> {
  return db.goals.orderBy('createdAt').reverse().toArray()
}

export async function goalWithSteps(goalId: string, db: OptimizerDB = defaultDb) {
  const [goal, steps] = await Promise.all([db.goals.get(goalId), db.goalSteps.where('goalId').equals(goalId).toArray()])
  if (!goal) return null
  steps.sort((a, b) => a.phaseOrder - b.phaseOrder || a.order - b.order)
  return { goal, steps }
}

// ---------- Sauvegarde ----------

export async function exportBackup(now: string, db: OptimizerDB = defaultDb): Promise<Backup> {
  const [goals, goalSteps, logEntries] = await Promise.all([db.goals.toArray(), db.goalSteps.toArray(), db.logEntries.toArray()])
  return { format: BACKUP_FORMAT, version: 1, exportedAt: now, goals, goalSteps, logEntries }
}

/** À appeler une fois le fichier téléchargé : sert au rappel de sauvegarde. */
export async function markExported(now: string, db: OptimizerDB = defaultDb): Promise<void> {
  await db.meta.put({ key: LAST_EXPORT, value: now })
}

export async function lastExportAt(db: OptimizerDB = defaultDb): Promise<string | null> {
  return (await db.meta.get(LAST_EXPORT))?.value ?? null
}

export type ParsedBackup = { ok: true; backup: Backup } | { ok: false; error: string }

/** Lit et valide un fichier de sauvegarde. Un fichier invalide est refusé en entier. */
export function parseBackup(text: string): ParsedBackup {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    return { ok: false, error: "Ce fichier n'est pas du JSON valide." }
  }
  if (typeof json !== 'object' || json === null || (json as { format?: unknown }).format !== BACKUP_FORMAT) {
    return { ok: false, error: "Ce fichier n'est pas une sauvegarde Optimizer." }
  }
  const parsed = Backup.safeParse(json)
  return parsed.success ? { ok: true, backup: parsed.data } : { ok: false, error: `Sauvegarde invalide. ${describe(parsed.error)}` }
}

export interface ImportPlan {
  /** Objectifs du fichier absents de l'appareil : ils seront ajoutés. */
  added: Goal[]
  /** Objectifs déjà présents : gardés tels quels. */
  existing: Goal[]
}

/** Ce que ferait l'import, pour le récapitulatif avant confirmation. */
export async function planImport(backup: Backup, db: OptimizerDB = defaultDb): Promise<ImportPlan> {
  const present = new Set(await db.goals.bulkGet(backup.goals.map((g) => g.id)).then((goals) => goals.filter(Boolean).map((g) => g!.id)))
  return {
    added: backup.goals.filter((goal) => !present.has(goal.id)),
    existing: backup.goals.filter((goal) => present.has(goal.id)),
  }
}

/**
 * Importe par fusion : ce qui manque est ajouté, ce qui existe déjà sur
 * l'appareil est gardé tel quel. Seuls les objectifs ajoutés apportent leurs
 * étapes et leur journal.
 */
export async function importBackup(backup: Backup, db: OptimizerDB = defaultDb): Promise<ImportPlan> {
  return db.transaction('rw', db.goals, db.goalSteps, db.logEntries, async () => {
    const plan = await planImport(backup, db)
    const addedIds = new Set(plan.added.map((goal) => goal.id))
    await db.goals.bulkAdd(plan.added)
    await db.goalSteps.bulkAdd(backup.goalSteps.filter((step) => addedIds.has(step.goalId)))
    await db.logEntries.bulkAdd(backup.logEntries.filter((entry) => addedIds.has(entry.goalId)))
    return plan
  })
}

// ---------- Stockage persistant ----------

/**
 * Demande au navigateur de ne pas effacer les données de l'app pour faire de
 * la place. Le navigateur peut refuser ; sans effet si l'API n'existe pas.
 */
export async function requestPersistence(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false
  return (await navigator.storage.persisted()) || navigator.storage.persist()
}

export async function isPersisted(): Promise<boolean | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) return null
  return navigator.storage.persisted()
}
