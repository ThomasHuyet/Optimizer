/**
 * Exporte le schéma Zod Template en JSON Schema (templates/template.schema.json).
 * Chaque template y fait référence via "$schema" : VS Code propose alors
 * l'autocomplétion et souligne les erreurs pendant la saisie.
 */
import { writeFileSync } from 'node:fs'
import { generateJsonSchema, SCHEMA_PATH } from './json-schema'

writeFileSync(SCHEMA_PATH, generateJsonSchema())
console.log(`JSON Schema écrit dans ${SCHEMA_PATH}`)
