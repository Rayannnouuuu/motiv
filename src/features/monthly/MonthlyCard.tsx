import { useRef } from 'react'
import { useActions, useAppData } from '../../data/AppDataContext'
import { Icon } from '../../design/icons'
import { daysBetween, shortDate } from '../../domain/date'
import { challengeOf, firstDay, nextMonth, XP_MONTHLY, type MonthlyCheck } from '../../domain/monthly'
import type { Proof } from '../../domain/model'
import { Button } from '../../ui/Button'
import { Gauge } from '../../ui/Gauge'
import { shrinkPhoto } from '../proofs/media'
import { useRun } from '../settings/useRun'
import { useMonthly } from './useMonthly'

const monthName = (month: string) => new Date(`${month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })

/** Ce que mesure l'appli : « 120 / 200 pompes (meilleure séance) ». */
function measured(c: MonthlyCheck, value: number, target: number): string {
  switch (c.kind) {
    case 'reps':
      return `${value} / ${target} ${c.exerciseId === 'pompes' ? 'pompes' : 'tractions'} (meilleure séance)`
    case 'longRun':
      return `${value.toLocaleString('fr-FR')} / ${target} km (plus longue sortie du mois)`
    case 'monthKm':
      return `${value.toLocaleString('fr-FR')} / ${target} km ce mois-ci`
    case 'sessions':
      return `${value} / ${target} séances ce mois-ci`
    case 'relative':
      return `${value} / ${target} kg (meilleure série de ${c.reps})`
    case 'proof':
      return ''
  }
}

/**
 * Le défi du mois (lot 38), dans Aujourd'hui : imposé par l'appli. Sa progression quand l'appli le mesure, sinon la photo
 * de preuve ; ce qu'il rapporte et ce qu'il coûte.
 */
export function MonthlyCard() {
  const { today } = useAppData()
  const { saveProof } = useActions()
  const { busy, error, run } = useRun()
  const input = useRef<HTMLInputElement>(null)
  const { month, progress, paused } = useMonthly()
  const challenge = challengeOf(month)
  const left = daysBetween(today, firstDay(nextMonth(month)))
  const { check } = challenge
  return (
    <section aria-label="Défi du mois" className="flex flex-col gap-2 rounded-xl border-2 border-record bg-surface px-4 py-3 shadow-card">
      <p className="t-overline text-muted">
        Défi du mois · {monthName(month)}
        {!progress.done && ` · encore ${left} jour${left > 1 ? 's' : ''}`}
      </p>
      <p className="t-title3 font-bold">{challenge.title}</p>
      <p className="t-subhead">{challenge.detail}</p>
      {progress.done ? (
        <p className="t-headline flex items-center gap-1.5 text-sport">
          <Icon name="check" /> Réussi le {shortDate(progress.doneOn!)} · +{XP_MONTHLY} XP
        </p>
      ) : check.kind === 'proof' ? (
        <>
          <Button tone="sport" disabled={busy} onClick={() => input.current?.click()}>
            <Icon name="camera" />
            J’ai réussi : photo de preuve
          </Button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            capture="environment"
            aria-label="Photo de preuve du défi"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file)
                void run(async () => {
                  const { bytes, mime } = await shrinkPhoto(file)
                  const proof: Proof = {
                    id: crypto.randomUUID(),
                    createdAt: new Date().toISOString(),
                    discipline: 'sport',
                    kind: 'photo',
                    day: today,
                    mime,
                    challenge: month,
                  }
                  await saveProof(proof, bytes)
                })
            }}
          />
        </>
      ) : progress.target === null ? (
        <p className="t-subhead text-danger">Pèse-toi d’abord (Moi › Profil) : le défi se calcule sur ton poids de corps.</p>
      ) : (
        <>
          <Gauge
            value={Math.min(progress.value ?? 0, progress.target)}
            max={progress.target}
            color="sport"
            label={`Défi du mois : ${measured(check, progress.value ?? 0, progress.target)}`}
            className="h-2.5"
          />
          <p className="t-footnote tabular-nums">{measured(check, progress.value ?? 0, progress.target)}</p>
        </>
      )}
      {paused && !progress.done && (
        <p className="t-subhead font-semibold">Muscu en pause (blessure) : ce défi ne te coûtera rien ce mois-ci. Soigne-toi d’abord.</p>
      )}
      {error && (
        <p role="alert" className="t-footnote text-danger">
          {error}
        </p>
      )}
      <p className="t-footnote text-muted">
        Réussi : +{XP_MONTHLY} XP. Raté à la fin du mois : −{XP_MONTHLY} XP Commando. Découpe comme tu veux ; une douleur inhabituelle, tu t’arrêtes : le défi
        ne vaut pas une blessure.
      </p>
    </section>
  )
}

/** Le défi du mois dernier raté : bandeau rouge tout le mois (lot 38). */
export function MonthlyFailed() {
  const { results } = useMonthly()
  const last = results.at(-2)
  if (!last || last.status !== 'failed') return null
  return (
    <section role="alert" aria-label="Défi raté" className="rounded-xl border-2 border-danger bg-danger/10 px-4 py-3">
      <p className="t-headline text-danger">
        ⚠️ Défi de {monthName(last.month)} raté : {last.challenge.title.charAt(0).toLowerCase() + last.challenge.title.slice(1)}
      </p>
      <p className="t-subhead">−{XP_MONTHLY} XP Commando. Celui de ce mois-ci ne t’échappera pas.</p>
    </section>
  )
}
