/**
 * Valide tous les fichiers templates/*.json (lancé en CI à chaque PR).
 *  1. forme : schéma Zod ;
 *  2. règles croisées : rules.ts ;
 *  3. règles du catalogue : id = nom du fichier, ids uniques ;
 *  4. le JSON Schema exporté est à jour.
 * Code de sortie 1 au moindre problème, ce qui fait échouer la CI.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateTemplate } from '../src/catalog/validate'
import { generateJsonSchema, SCHEMA_PATH } from './json-schema'

const dir = fileURLToPath(new URL('../templates', import.meta.url))
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.schema.json')).sort()

let failures = 0
const fail = (file: string, message: string) => {
  failures++
  console.error(`✗ ${file} — ${message}`)
}

const seenIds = new Map<string, string>()
for (const file of files) {
  let json: unknown
  try {
    json = JSON.parse(readFileSync(join(dir, file), 'utf8'))
  } catch (error) {
    fail(file, `JSON illisible : ${(error as Error).message}`)
    continue
  }

  const result = validateTemplate(json)
  if (!result.ok) {
    for (const error of result.errors) fail(file, `${error.path} : ${error.message}`)
    continue
  }

  const { id } = result.template
  if (id !== basename(file, '.json')) fail(file, `l'id "${id}" doit correspondre au nom du fichier`)
  const other = seenIds.get(id)
  if (other) fail(file, `id "${id}" déjà utilisé par ${other}`)
  seenIds.set(id, file)
  console.log(`✓ ${file}`)
}

if (files.length === 0) fail('templates/', 'aucun template trouvé')

let current = ''
try {
  current = readFileSync(SCHEMA_PATH, 'utf8')
} catch {
  // fichier absent : traité comme périmé
}
if (current !== generateJsonSchema()) {
  fail('template.schema.json', 'périmé : lance npm run schema:export et commite le résultat')
}

if (failures > 0) {
  console.error(`\n${failures} erreur(s).`)
  process.exit(1)
}
console.log(`\n${files.length} templates valides.`)
