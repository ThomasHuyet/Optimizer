import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { Template } from '../src/catalog/schema'

export const SCHEMA_PATH = fileURLToPath(new URL('../templates/template.schema.json', import.meta.url))

export function generateJsonSchema(): string {
  return JSON.stringify(z.toJSONSchema(Template, { io: 'input' }), null, 2) + '\n'
}
