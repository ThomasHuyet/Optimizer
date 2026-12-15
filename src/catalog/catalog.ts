import { validateTemplate } from './validate'
import type { Template } from './schema'

// Vite embarque tous les fichiers templates/*.json dans l'app au moment du build.
const files = import.meta.glob<unknown>('../../templates/*.json', { eager: true, import: 'default' })

export interface CatalogEntry {
  file: string
  template?: Template
  errors?: string[]
}

/** Le catalogue est validé au chargement : un template invalide est signalé, pas affiché. */
export const catalog: CatalogEntry[] = Object.entries(files)
  .filter(([path]) => !path.endsWith('.schema.json'))
  .map(([path, json]) => {
    const file = path.split('/').pop()!
    const result = validateTemplate(json)
    return result.ok
      ? { file, template: result.template }
      : { file, errors: result.errors.map((e) => `${e.path} : ${e.message}`) }
  })

/** Templates valides, par id. */
export function templateById(id: string | undefined): Template | undefined {
  return catalog.find((entry) => entry.template?.id === id)?.template
}
