/**
 * Base locale de l'app (IndexedDB, via Dexie).
 *
 * Dans `stores`, on ne déclare que la clé primaire (premier nom) et les champs
 * sur lesquels on cherche ou trie (les index). Les autres champs sont stockés
 * sans être déclarés.
 *
 * Changer cette structure plus tard = ajouter `db.version(2)` avec une fonction
 * de migration, sans jamais modifier la version 1 : c'est ce qui permet de faire
 * évoluer une base déjà remplie sans perdre de données.
 */
import { Dexie, type EntityTable } from 'dexie'
import type { Goal, GoalStep, LogEntry } from './schema'

/** Petites valeurs de réglage, ex. la date du dernier export. */
export interface MetaEntry {
  key: string
  value: string
}

export type OptimizerDB = Dexie & {
  goals: EntityTable<Goal, 'id'>
  goalSteps: EntityTable<GoalStep, 'id'>
  logEntries: EntityTable<LogEntry, 'id'>
  meta: EntityTable<MetaEntry, 'key'>
}

export function openDb(name = 'optimizer'): OptimizerDB {
  const db = new Dexie(name) as OptimizerDB
  db.version(1).stores({
    goals: 'id, status, createdAt',
    goalSteps: 'id, goalId',
    logEntries: 'id, goalId, stepId, at',
    meta: 'key',
  })
  return db
}

/** La base utilisée par l'app. Les tests ouvrent la leur avec `openDb`. */
export const db = openDb()
