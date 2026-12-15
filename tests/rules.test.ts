import { describe, expect, it } from 'vitest'
import { checkTemplate, effectiveDependencies } from '../src/catalog/rules'
import type { Template } from '../src/catalog/schema'
import { stepOf, validTemplate } from './fixtures'

/** Renvoie les messages d'erreur d'un template modifié par `mutate`. */
function errorsAfter(mutate: (t: Template) => void): string[] {
  const t = validTemplate()
  mutate(t)
  return checkTemplate(t).map((e) => `${e.path} : ${e.message}`)
}

const expectError = (mutate: (t: Template) => void, fragment: string) =>
  expect(errorsAfter(mutate).join('\n')).toContain(fragment)

describe('règles croisées', () => {
  it('ne signale rien sur le template de test', () => {
    expect(checkTemplate(validTemplate())).toEqual([])
  })

  it('finalStepId doit exister', () => {
    expectError((t) => (t.finalStepId = 'inexistante'), "aucune étape n'a l'id inexistante")
  })

  it('l’étape finale ne peut pas être optionnelle', () => {
    expectError((t) => (stepOf(t, 'fin').optional = true), 'ne peut pas être optionnelle')
  })

  it('ids d’étape uniques dans tout le template', () => {
    expectError((t) => (stepOf(t, 'attente').id = 'debut'), "id d'étape en double")
  })

  it('dependsOn doit viser des étapes existantes', () => {
    expectError((t) => (stepOf(t, 'seances').dependsOn = ['fantome']), 'étape inconnue : fantome')
  })

  it('détecte un cycle de dépendances', () => {
    expectError((t) => (stepOf(t, 'debut').dependsOn = ['seances']), 'cycle de dépendances')
  })

  it('anchor previous exige exactement une dépendance', () => {
    expectError((t) => (stepOf(t, 'fin').dependsOn = ['debut', 'seances']), 'exactement une dépendance')
  })

  it('mandatory et optional sont exclusifs', () => {
    expectError((t) => (stepOf(t, 'debut').optional = true), 'mandatory et optional')
  })

  it('needsTargetDate doit suivre les ancrages à rebours', () => {
    expectError((t) => (stepOf(t, 'debut').schedule = { anchor: 'target', offsetDays: -10 }), 'needsTargetDate doit valoir true')
    expectError((t) => (t.needsTargetDate = true), 'needsTargetDate doit valoir false')
  })

  it('ancrage à rebours : offset négatif ou nul', () => {
    expectError((t) => {
      t.needsTargetDate = true
      stepOf(t, 'debut').schedule = { anchor: 'target', offsetDays: 5 }
    }, 'doit être ≤ 0')
  })

  it('les {param} des textes doivent être déclarés', () => {
    expectError((t) => (stepOf(t, 'debut').title = 'Aller à {ville}'), 'paramètre inconnu : ville')
  })

  it('un {param} facultatif sans défaut ne peut pas apparaître dans un texte', () => {
    expectError((t) => (t.params![0]!.required = false), 'peut être vide')
  })

  it('seuil C ≤ nombre d’items sans userItems', () => {
    expectError((t) => Object.assign(stepOf(t, 'liste').config, { threshold: 3 }), 'seuil 3 supérieur')
  })

  it('seuil C depuis un paramètre : type number exigé (extension 14/12)', () => {
    expectError((t) => Object.assign(stepOf(t, 'liste').config, { threshold: { param: 'evenement' } }), 'doit être de type number')
  })

  it('R : la référence de paramètre doit viser un nombre', () => {
    expectError((t) => Object.assign(stepOf(t, 'seances').config, { targetSessions: { param: 'niveau' } }), 'doit être de type number')
  })

  it('M ordinale : cible dans l’échelle', () => {
    expectError((t) => Object.assign(stepOf(t, 'fin').config, { target: 'C2' }), '"C2" n\'est pas dans')
  })

  it('M ordinale : direction up uniquement', () => {
    expectError((t) => Object.assign(stepOf(t, 'fin').config, { direction: 'down' }), 'toujours vers le haut')
  })

  it('M ordinale depuis un paramètre : options incluses dans l’échelle (extension 14/12)', () => {
    expectError((t) => (t.params![2]!.options = ['A2', 'B1']), 'absentes de l\'échelle : B1')
  })

  it('M numérique : cible texte refusée sauf "ask"', () => {
    const numeric = { metric: 'Distance', direction: 'up', scale: { type: 'numeric' }, baseline: 'ask' } as const
    expectError((t) => Object.assign(stepOf(t, 'fin').config, { ...numeric, target: 'loin' }), 'échelle numérique')
    expect(errorsAfter((t) => Object.assign(stepOf(t, 'fin').config, { ...numeric, target: 'ask' }))).toEqual([])
  })

  it('paramètre choice : default dans les options', () => {
    expectError((t) => (t.params![2]!.default = 'B2'), 'absent des options')
  })

  it('durationDays : min ≤ max', () => {
    expectError((t) => (t.durationDays = { min: 20, max: 10 }), 'min doit être inférieur')
  })
})

describe('dépendances effectives', () => {
  it('sans dependsOn, une étape dépend de la précédente dans l’ordre global', () => {
    const deps = effectiveDependencies(validTemplate())
    expect(deps.get('liste')).toEqual(['debut'])
    expect(deps.get('attente')).toEqual(['seances']) // première étape de la phase 2
    expect(deps.get('debut')).toEqual([])
  })
})

describe('extension E4', () => {
  it('une étape ancrée sur la précédente ne peut pas dépendre d’une étape optionnelle', () => {
    expectError((t) => (stepOf(t, 'attente').optional = true), 'anchor "previous" sur une étape optionnelle (attente)')
  })
})
