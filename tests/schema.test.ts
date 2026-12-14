import { describe, expect, it } from 'vitest'
import { Template } from '../src/catalog/schema'
import { stepOf, validTemplate } from './fixtures'

describe('schéma Zod Template', () => {
  it('accepte le template de test', () => {
    expect(Template.safeParse(validTemplate()).success).toBe(true)
  })

  it('refuse un champ inconnu (faute de frappe)', () => {
    const t = { ...validTemplate(), titel: 'oups' }
    expect(Template.safeParse(t).success).toBe(false)
  })

  it('refuse une étape R sans targetSessions', () => {
    const t = validTemplate()
    const step = stepOf(t, 'seances') as { config: Record<string, unknown> }
    delete step.config.targetSessions
    expect(Template.safeParse(t).success).toBe(false)
  })

  it('refuse une config qui ne correspond pas au kind', () => {
    const t = validTemplate()
    Object.assign(stepOf(t, 'debut'), { kind: 'W' }) // config {} au lieu de {durationDays}
    expect(Template.safeParse(t).success).toBe(false)
  })

  it('refuse un kind inconnu', () => {
    const t = validTemplate()
    Object.assign(stepOf(t, 'debut'), { kind: 'X' })
    expect(Template.safeParse(t).success).toBe(false)
  })

  it('refuse une catégorie hors liste', () => {
    expect(Template.safeParse({ ...validTemplate(), category: 'jardinage' }).success).toBe(false)
  })

  it('refuse un id qui n’est pas un slug', () => {
    expect(Template.safeParse({ ...validTemplate(), id: 'Mon Template' }).success).toBe(false)
  })

  it('refuse une phase sans étape', () => {
    const t = validTemplate()
    t.phases[0]!.steps = []
    expect(Template.safeParse(t).success).toBe(false)
  })

  it('accepte une fréquence R absente (extension 14/12)', () => {
    const t = validTemplate()
    const step = stepOf(t, 'seances') as { config: Record<string, unknown> }
    delete step.config.frequency
    expect(Template.safeParse(t).success).toBe(true)
  })

  it('accepte une cible M "ask" (extension 14/12)', () => {
    const t = validTemplate()
    Object.assign(stepOf(t, 'fin'), {
      config: { metric: 'Mots', direction: 'up', scale: { type: 'numeric' }, target: 'ask', baseline: 'ask' },
    })
    expect(Template.safeParse(t).success).toBe(true)
  })
})
