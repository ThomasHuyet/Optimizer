import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { dayOf, formatDayLong } from '../lib/days'
import { exportBackup, importBackup, isPersisted, lastExportAt, markExported, parseBackup, planImport, type ImportPlan } from '../tracking/repo'
import type { Backup } from '../tracking/schema'
import { Button, Card, PageTitle, Warning } from '../ui/components'

export function BackupPage() {
  const lastExport = useLiveQuery(() => lastExportAt(), [], undefined)
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [pending, setPending] = useState<{ backup: Backup; plan: ImportPlan } | null>(null)
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null)

  useEffect(() => {
    isPersisted().then(setPersisted, () => setPersisted(null))
  }, [])

  const onExport = async () => {
    const now = new Date().toISOString()
    const backup = await exportBackup(now)
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `optimizer-sauvegarde-${dayOf()}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    await markExported(now)
    setMessage({ kind: 'ok', text: `Fichier enregistré : ${backup.goals.length} objectif(s). Range-le hors de ce téléphone (Drive, PC).` })
  }

  const onFile = async (file: File | undefined) => {
    setMessage(null)
    setPending(null)
    if (!file) return
    const parsed = parseBackup(await file.text())
    if (!parsed.ok) return setMessage({ kind: 'error', text: parsed.error })
    setPending({ backup: parsed.backup, plan: await planImport(parsed.backup) })
  }

  const onImport = async () => {
    if (!pending) return
    try {
      const plan = await importBackup(pending.backup)
      setMessage({ kind: 'ok', text: `${plan.added.length} objectif(s) ajouté(s).` })
    } catch (error) {
      setMessage({ kind: 'error', text: `Import annulé, rien n'a changé. ${error instanceof Error ? error.message : ''}` })
    }
    setPending(null)
  }

  return (
    <>
      <Link to="/" className="text-sm text-sky-400 hover:underline">
        ← Mes objectifs
      </Link>
      <div className="mt-3">
        <PageTitle subtitle="Tes objectifs ne vivent que dans ce navigateur, sur cet appareil.">Sauvegarde</PageTitle>
      </div>

      <div className="space-y-4">
        <Card>
          <h2 className="font-semibold">Exporter</h2>
          <p className="mt-1 text-sm text-slate-400">
            {lastExport ? `Dernier export le ${formatDayLong(dayOf(lastExport))}.` : 'Aucun export pour l’instant.'} Le fichier sert aussi à
            transférer tes objectifs vers un autre appareil.
          </p>
          <Button className="mt-3" onClick={onExport}>
            Télécharger la sauvegarde
          </Button>
        </Card>

        <Card>
          <h2 className="font-semibold">Importer</h2>
          <p className="mt-1 text-sm text-slate-400">Ajoute les objectifs du fichier absents de cet appareil. Ceux déjà présents ne changent pas.</p>
          <input
            type="file"
            accept="application/json,.json"
            className="mt-3 block w-full text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-slate-700 file:px-3 file:py-2 file:text-slate-100"
            onChange={(e) => onFile(e.target.files?.[0])}
          />
          {pending && (
            <div className="mt-3 space-y-3 text-sm">
              <p>
                {pending.plan.added.length} objectif(s) à ajouter
                {pending.plan.existing.length > 0 && `, ${pending.plan.existing.length} déjà présent(s) gardé(s) tel(s) quel(s)`}.
              </p>
              <div className="flex gap-3">
                <Button variant="secondary" onClick={() => setPending(null)}>
                  Annuler
                </Button>
                <Button onClick={onImport} disabled={pending.plan.added.length === 0}>
                  Importer
                </Button>
              </div>
            </div>
          )}
        </Card>

        {message && <p className={`text-sm ${message.kind === 'ok' ? 'text-emerald-300' : 'text-red-400'}`}>{message.text}</p>}

        <Card>
          <h2 className="font-semibold">Protection contre l’effacement</h2>
          <p className="mt-1 text-sm text-slate-400">
            {persisted === true && 'Stockage persistant accordé : le navigateur ne videra pas les données pour faire de la place.'}
            {persisted === false && 'Stockage persistant non accordé pour l’instant : le navigateur peut vider les données s’il manque de place.'}
            {persisted === null && 'Ce navigateur ne dit pas si le stockage est persistant.'}
          </p>
          <div className="mt-3">
            <Warning>
              Installe l’app sur ton écran d’accueil : sur iPhone, Safari efface les données d’un site non installé après 7 jours sans visite. Un
              téléphone perdu ou un « effacer les données de navigation » efface tout : garde un export récent.
            </Warning>
          </div>
        </Card>
      </div>
    </>
  )
}
