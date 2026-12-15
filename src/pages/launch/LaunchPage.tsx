import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { templateById } from '../../catalog/catalog'
import type { Template } from '../../catalog/schema'
import { dayOf } from '../../lib/days'
import { buildGoal, checkLaunch, initialForm, type LaunchForm } from '../../tracking/launch'
import { createGoal, requestPersistence } from '../../tracking/repo'
import { Button, PageTitle } from '../../ui/components'
import { withoutParams } from '../../ui/labels'
import { NotFoundPage } from '../NotFoundPage'
import { ParamsScreen } from './ParamsScreen'
import { RecapScreen } from './RecapScreen'
import { StepsScreen } from './StepsScreen'

const SCREENS = ['Paramètres et dates', 'Étapes', 'Récapitulatif']

/** Écran sur lequel s'affiche chaque erreur, d'après sa clé. */
const screenOf = (key: string) => (key.startsWith('measure.') || key.startsWith('items.') ? 1 : 0)

export function LaunchPage() {
  const template = templateById(useParams().templateId)
  if (!template) return <NotFoundPage message="Ce template n’existe pas." />
  // `key` : un autre template repart d'un formulaire neuf.
  return <Wizard key={template.id} template={template} />
}

export type UpdateForm = (update: (form: LaunchForm) => LaunchForm) => void

function Wizard({ template }: { template: Template }) {
  const navigate = useNavigate()
  // L'état de l'assistant vit ici, en mémoire : rien n'est enregistré avant « Créer l'objectif ».
  const [form, setForm] = useState(() => initialForm(template, dayOf()))
  const [screen, setScreen] = useState(0)
  const [showErrors, setShowErrors] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)

  const check = useMemo(() => checkLaunch(template, form), [template, form])
  // Aperçu du plan pour afficher les dates : les mesures et items n'influent pas sur les dates.
  const preview = useMemo(() => {
    const input = checkLaunch(template, { ...form, measures: {}, userItems: {} }).input
    return input ? buildGoal(template, input, new Date().toISOString()) : null
  }, [template, form])

  const errorsHere = Object.keys(check.errors).filter((key) => screenOf(key) === screen)
  const errors = showErrors ? check.errors : {}

  const goTo = (next: number) => {
    setShowErrors(false)
    setScreen(next)
    window.scrollTo(0, 0)
  }
  const onContinue = () => (errorsHere.length > 0 ? setShowErrors(true) : goTo(screen + 1))

  const onCreate = async () => {
    if (!check.input) return
    setSaving(true)
    setSaveError(null)
    try {
      const built = buildGoal(template, check.input, new Date().toISOString())
      await createGoal(built)
      await requestPersistence().catch(() => false)
      navigate(`/objectifs/${built.goal.id}`, { replace: true })
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : String(error))
      setSaving(false)
    }
  }

  const update: UpdateForm = (fn) => setForm((current) => fn(current))

  return (
    <>
      <Link to={`/catalogue/${template.id}`} className="text-sm text-sky-400 hover:underline">
        ← {withoutParams(template.title)}
      </Link>
      <div className="mt-3">
        <PageTitle subtitle={`Étape ${screen + 1} sur 3 · ${SCREENS[screen]}`}>Lancer l’objectif</PageTitle>
      </div>

      {screen === 0 && <ParamsScreen template={template} form={form} update={update} errors={errors} />}
      {screen === 1 && preview && (
        <StepsScreen template={template} form={form} update={update} errors={errors} warnings={check.warnings} preview={preview} />
      )}
      {screen === 2 && preview && <RecapScreen template={template} form={form} update={update} preview={preview} />}

      {showErrors && errorsHere.length > 0 && <p className="mt-6 text-sm text-red-400">Corrige les champs en rouge pour continuer.</p>}
      {saveError && <p className="mt-6 text-sm text-red-400">{saveError}</p>}

      <div className="mt-8 flex gap-3">
        {screen > 0 && (
          <Button variant="secondary" onClick={() => goTo(screen - 1)} disabled={saving}>
            Retour
          </Button>
        )}
        {screen < 2 ? (
          <Button className="flex-1" onClick={onContinue}>
            Continuer
          </Button>
        ) : (
          <Button className="flex-1" onClick={onCreate} disabled={saving || !check.input}>
            {saving ? 'Création…' : 'Créer l’objectif'}
          </Button>
        )}
      </div>
    </>
  )
}
