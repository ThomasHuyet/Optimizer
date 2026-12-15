import { describe, expect, it } from 'vitest'
import { buildGoal, checkLaunch, resolveText } from '../src/tracking/launch'
import { lateAtLaunch, planSteps } from '../src/tracking/plan'
import { Goal, GoalStep } from '../src/tracking/schema'
import { filledForm, loadTemplate, NOW, sequentialIds, TEMPLATE_IDS, validInput } from './helpers'

const build = (templateId: string, patch: Parameters<typeof filledForm>[2] = {}, startDate = '2026-12-15') => {
  const template = loadTemplate(templateId)
  return buildGoal(template, validInput(template, filledForm(template, startDate, patch)), NOW, sequentialIds())
}

const stepBySource = (steps: GoalStep[], sourceId: string) => {
  const step = steps.find((s) => s.sourceStepId === sourceId)
  if (!step) throw new Error(`étape ${sourceId} absente`)
  return step
}

describe('buildGoal sur les 9 templates', () => {
  it.each(TEMPLATE_IDS)('%s : le résultat passe les schémas du suivi', (id) => {
    const { goal, steps } = build(id)
    expect(Goal.safeParse(goal).error?.issues).toBeUndefined()
    for (const step of steps) expect(GoalStep.safeParse(step).error?.issues).toBeUndefined()
    // Toutes les dépendances visent une étape de l'objectif.
    const ids = new Set(steps.map((s) => s.id))
    for (const step of steps) for (const dep of step.dependsOn) expect(ids.has(dep)).toBe(true)
    // L'étape finale existe.
    expect(ids.has(goal.finalStepId)).toBe(true)
    // Les titres n'ont plus de {param}.
    expect(goal.title).not.toMatch(/[{}]/)
    for (const step of steps) expect(step.title).not.toMatch(/[{}]/)
  })
})

describe('résolution', () => {
  it('remplace les paramètres dans les textes', () => {
    expect(resolveText('City trip à {destination}', { destination: 'Lisbonne' })).toBe('City trip à Lisbonne')
    expect(resolveText('City trip à {destination}', {})).toBe('City trip à …')
  })

  it('emploi : 5 candidatures par semaine × 8 = 40 sessions, fréquence 5 par semaine', () => {
    const { steps } = build('emploi', { params: { poste: 'Data analyst', zone: 'Lyon', parSemaine: '5' } })
    const candidatures = stepBySource(steps, 'candidatures')
    expect(candidatures.kind === 'R' && candidatures.config).toMatchObject({ targetSessions: 40, frequency: { count: 5, per: 'week' } })
  })

  it('city trip : seuil des activités = nombre de nuits, items ajoutés gardés', () => {
    const { steps, goal } = build('city-trip', {
      params: { destination: 'Lisbonne', nuits: '3', budget: '', voyageurs: '2' },
      userItems: { activites: ['Belém', 'Alfama'] },
    })
    expect(goal.title).toBe('City trip à Lisbonne')
    expect(goal.params).toEqual({ destination: 'Lisbonne', nuits: 3, voyageurs: 2 })
    const activites = stepBySource(steps, 'activites')
    expect(activites.kind === 'C' && activites.config).toMatchObject({
      threshold: 3,
      items: [{ id: 'u-1', label: 'Belém' }, { id: 'u-2', label: 'Alfama' }],
    })
  })

  it('langue : départ et cible de la mesure finale viennent des paramètres', () => {
    const { steps } = build('langue-palier', { params: { langue: 'espagnol', niveauDepart: 'A2', niveauCible: 'B1', minutes: '15' } })
    const test = stepBySource(steps, 'test-final')
    expect(test.kind === 'M' && test.config).toMatchObject({ baseline: 'A2', target: 'B1' })
  })

  it('bière : densité laissée vide → null (extension E1)', () => {
    const { steps } = build('biere')
    const densite = stepBySource(steps, 'densite')
    expect(densite.kind === 'M' && densite.config).toMatchObject({ baseline: null, target: null })
  })

  it('mesure saisie avec une virgule décimale', () => {
    const { steps } = build('biere', { measures: { densite: { baseline: '1,050', target: '1,010' } } })
    const densite = stepBySource(steps, 'densite')
    expect(densite.kind === 'M' && densite.config).toMatchObject({ baseline: 1.05, target: 1.01 })
  })
})

describe('étapes optionnelles', () => {
  it('cuisine : retirer la dernière étape optionnelle ne casse rien', () => {
    const { steps } = build('cuisine-7j', { excluded: ['refaire-seul'] })
    expect(steps.map((s) => s.sourceStepId)).not.toContain('refaire-seul')
  })

  it('emploi : sans la lettre, profils dépend toujours du CV', () => {
    const { steps } = build('emploi', { excluded: ['lettre'] })
    expect(stepBySource(steps, 'profils').dependsOn).toEqual([stepBySource(steps, 'cv').id])
  })

  it('une dépendance retirée est remplacée par ses propres dépendances', () => {
    const template = loadTemplate('marathon')
    // Rend « allegees » dépendante du semi (optionnel), qui dépend d'« endurance ».
    template.phases.flatMap((p) => p.steps).find((s) => s.id === 'allegees')!.dependsOn = ['semi']
    const form = filledForm(template, '2026-12-15', { excluded: ['semi'], params: { course: 'Paris', tempsVise: '' } })
    const { steps } = buildGoal(template, validInput(template, form), NOW, sequentialIds())
    expect(stepBySource(steps, 'allegees').dependsOn).toEqual([stepBySource(steps, 'endurance').id])
  })

  it('une étape non optionnelle ne peut pas être retirée', () => {
    const { steps } = build('emploi', { excluded: ['cv'] })
    expect(steps.map((s) => s.sourceStepId)).toContain('cv')
  })
})

describe('statut initial', () => {
  it('étapes sans dépendance à faire, les autres verrouillées', () => {
    const { steps } = build('emploi')
    expect(stepBySource(steps, 'criteres')).toMatchObject({ status: 'todo', unlockedAt: NOW })
    expect(stepBySource(steps, 'entreprises').status).toBe('locked')
    expect(stepBySource(steps, 'entreprises').unlockedAt).toBeUndefined()
  })
})

describe('dates', () => {
  it('marathon le 12 avril : inscription le 21 décembre, course le 12 avril', () => {
    const { goal, steps } = build('marathon', { params: { course: 'Paris', tempsVise: '' }, targetDate: '2027-04-12' }, '2026-12-14')
    const plan = planSteps(goal, steps)
    expect(plan.get(stepBySource(steps, 'inscription').id)).toEqual({ start: '2026-12-21', end: '2026-12-21' })
    expect(plan.get(stepBySource(steps, 'finir').id)?.start).toBe('2027-04-12')
    expect(lateAtLaunch(goal, steps, '2026-12-14')).toBe(0)
  })

  it('marathon le 1er février : des étapes sont déjà en retard', () => {
    const { goal, steps } = build('marathon', { params: { course: 'Paris', tempsVise: '' }, targetDate: '2027-02-01' }, '2026-12-14')
    expect(plan(goal, steps, 'inscription').start).toBe('2026-10-12')
    expect(lateAtLaunch(goal, steps, '2026-12-14')).toBeGreaterThan(0)
  })

  it('fenêtre : emploi, candidatures de J+7 à J+63', () => {
    const { goal, steps } = build('emploi')
    expect(plan(goal, steps, 'candidatures')).toEqual({ start: '2026-12-22', end: '2027-02-16' })
  })

  it('étape sans date ancrée sur une étape non faite : « après … »', () => {
    const { goal, steps } = build('biere')
    expect(plan(goal, steps, 'fermentation')).toEqual({ after: 'Brasser et mettre en fermentation' })
  })

  it('attente débloquée avant le début : compte à partir du début (extension E3)', () => {
    const { goal, steps } = build('biere', {}, '2027-01-10')
    const fermentation = stepBySource(steps, 'fermentation')
    Object.assign(fermentation, { status: 'in_progress', unlockedAt: NOW })
    expect(plan(goal, steps, 'fermentation')).toEqual({ start: '2027-01-10', end: '2027-01-24' })
  })

  it('début dans le passé : les étapes déjà passées sont en retard', () => {
    const { goal, steps } = build('piano-7j', {}, '2026-12-01')
    expect(lateAtLaunch(goal, steps, '2026-12-15')).toBe(steps.length)
  })
})

function plan(goal: Goal, steps: GoalStep[], sourceId: string) {
  return planSteps(goal, steps).get(stepBySource(steps, sourceId).id)!
}

describe('règles de saisie', () => {
  const errorsOf = (templateId: string, patch: Parameters<typeof filledForm>[2]) => {
    const template = loadTemplate(templateId)
    return checkLaunch(template, filledForm(template, '2026-12-15', patch)).errors
  }

  it('paramètre obligatoire vide', () => {
    expect(errorsOf('city-trip', { params: { destination: ' ', nuits: '2', voyageurs: '1', budget: '' } })).toMatchObject({
      'param.destination': 'Champ obligatoire',
    })
  })

  it('paramètre numérique : entier ≥ 1', () => {
    for (const nuits of ['0', '1.5', 'deux']) {
      expect(errorsOf('city-trip', { params: { destination: 'Rome', nuits, voyageurs: '1', budget: '' } })).toHaveProperty('param.nuits')
    }
  })

  it('langue : niveau cible sous le niveau de départ refusé, erreur sur le paramètre', () => {
    const errors = errorsOf('langue-palier', { params: { langue: 'espagnol', niveauDepart: 'B2', niveauCible: 'B1', minutes: '15' } })
    expect(errors['param.niveauCible']).toContain('au-dessus du départ')
  })

  it('handstand : départ déjà au-delà de la cible refusé', () => {
    const errors = errorsOf('handstand', { measures: { hollow: { target: '', baseline: '40' }, 'mesure-mur': { target: '', baseline: '' } } })
    expect(errors['measure.hollow.target']).toContain('au-dessus du départ')
  })

  it('bière : densité visée au-dessus du départ refusée (mesure à la baisse)', () => {
    const errors = errorsOf('biere', { measures: { densite: { baseline: '1.010', target: '1.050' } } })
    expect(errors['measure.densite.target']).toContain('en dessous du départ')
  })

  it('date cible obligatoire et après le début', () => {
    expect(errorsOf('marathon', { params: { course: 'Paris', tempsVise: '' }, targetDate: '' })).toHaveProperty('targetDate')
    expect(errorsOf('marathon', { params: { course: 'Paris', tempsVise: '' }, targetDate: '2026-12-15' })).toHaveProperty('targetDate')
  })

  it('date impossible refusée', () => {
    expect(errorsOf('piano-7j', { startDate: '2027-02-30' })).toHaveProperty('startDate')
  })

  it('avertit quand une checklist ouverte manque d’items', () => {
    const template = loadTemplate('city-trip')
    const { warnings, errors } = checkLaunch(template, filledForm(template))
    expect(errors).toEqual({})
    expect(warnings.activites).toContain('au moins 2')
    expect(warnings['reserver-tot']).toContain('au moins un item')
  })

  it('item de checklist vide refusé', () => {
    expect(errorsOf('city-trip', { params: { destination: 'Rome', nuits: '2', voyageurs: '1', budget: '' }, userItems: { sac: [' '] } })).toHaveProperty(
      'items.sac',
    )
  })
})
