import { checkTemplate, type RuleError } from './rules'
import { Template } from './schema'

export type ValidationResult =
  | { ok: true; template: Template }
  | { ok: false; errors: RuleError[] }

/**
 * Valide un template en deux temps : la forme (schéma Zod), puis les règles
 * croisées. Les règles ne tournent que si la forme est correcte.
 */
export function validateTemplate(input: unknown): ValidationResult {
  const parsed = Template.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((issue) => ({
        path: issue.path.map(String).join('.') || '(racine)',
        message: issue.message,
      })),
    }
  }
  const errors = checkTemplate(parsed.data)
  return errors.length > 0 ? { ok: false, errors } : { ok: true, template: parsed.data }
}
