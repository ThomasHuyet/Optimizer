import type { Template } from '../src/catalog/schema'

/** Petit template valide, copié puis cassé exprès dans chaque test. */
export function validTemplate(): Template {
  // Nouvel objet à chaque appel : un test peut le modifier sans gêner les autres.
  const template: Template = {
    id: 'test',
    version: 1,
    title: 'Préparer {evenement}',
    category: 'evenement',
    description: 'Template de test.',
    durationDays: { min: 7, max: 14 },
    needsTargetDate: false,
    params: [
      { key: 'evenement', label: 'Événement', type: 'text', required: true },
      { key: 'parSemaine', label: 'Par semaine', type: 'number', default: 3, required: true },
      { key: 'niveau', label: 'Niveau visé', type: 'choice', options: ['A1', 'A2'], default: 'A2', required: true },
    ],
    finalStepId: 'fin',
    cyclable: false,
    phases: [
      {
        id: 'phase-1',
        order: 1,
        title: 'Phase 1',
        steps: [
          { id: 'debut', order: 1, title: 'Commencer', kind: 'S', config: {}, schedule: { anchor: 'start', offsetDays: 0 }, dependsOn: [], mandatory: true, optional: false },
          {
            id: 'liste',
            order: 2,
            title: 'Checklist',
            kind: 'C',
            config: { items: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], userItems: false, threshold: 'all' },
            mandatory: false,
            optional: true,
          },
          {
            id: 'seances',
            order: 3,
            title: 'Séances',
            kind: 'R',
            config: { targetSessions: { param: 'parSemaine', factor: 4 }, frequency: { count: { param: 'parSemaine' }, per: 'week' } },
            schedule: { anchor: 'start', offsetDays: 1, windowDays: 28 },
            dependsOn: ['debut'],
            mandatory: false,
            optional: false,
          },
        ],
      },
      {
        id: 'phase-2',
        order: 2,
        title: 'Phase 2',
        steps: [
          { id: 'attente', order: 1, title: 'Attendre', kind: 'W', config: { durationDays: 3 }, mandatory: false, optional: false },
          {
            id: 'fin',
            order: 2,
            title: 'Niveau final',
            kind: 'M',
            config: {
              metric: 'Niveau',
              direction: 'up',
              scale: { type: 'ordinal', values: ['A0', 'A1', 'A2'] },
              target: { param: 'niveau' },
              baseline: 'A0',
            },
            schedule: { anchor: 'previous', offsetDays: 2 },
            mandatory: false,
            optional: false,
          },
        ],
      },
    ],
  }
  return template
}

type AnyStep = Template['phases'][number]['steps'][number]

/** Accès direct à une étape du fixture, pour la modifier dans un test. */
export function stepOf(template: Template, id: string): AnyStep {
  const step = template.phases.flatMap((p) => p.steps).find((s) => s.id === id)
  if (!step) throw new Error(`étape ${id} absente du fixture`)
  return step
}
