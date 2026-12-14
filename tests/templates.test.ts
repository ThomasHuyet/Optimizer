import { readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { validateTemplate } from '../src/catalog/validate'

const dir = fileURLToPath(new URL('../templates', import.meta.url))
const files = readdirSync(dir).filter((f) => f.endsWith('.json') && !f.endsWith('.schema.json'))

describe('templates du catalogue', () => {
  it('contient les 9 templates V1', () => {
    expect(files).toHaveLength(9)
  })

  it.each(files)('%s est valide', (file) => {
    const result = validateTemplate(JSON.parse(readFileSync(`${dir}/${file}`, 'utf8')))
    expect(result.ok ? [] : result.errors).toEqual([])
  })
})
