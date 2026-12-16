import { useEffect, useRef } from 'react'
import { useActions, useAppData } from '../../data/AppDataContext'
import { COMMANDO_LOWER_ID, COMMANDO_TEST_ID, COMMANDO_UPPER_ID } from '../../domain/marathon/commando'
import { shortDate } from '../../domain/date'
import { CATCH_UP_DAYS, XP_MISSED } from '../../domain/marathon/debuffs'
import { itemLabel } from '../week/itemLabel'
import { useCommandoStatus } from './useCommandoStatus'

/**
 * Bandeau rouge du programme Commando (lot 35), en haut d'Aujourd'hui à chaque ouverture : les séances à rattraper
 * (avant quand), le gage et ce que ça a coûté. Il reste tant que ce n'est pas rattrapé ou payé.
 */
export function CommandoAlert() {
  const status = useCommandoStatus()
  const { data } = useAppData()
  if (!status || (status.pending.length === 0 && status.gage === 0)) return null
  const name = (id: string) => data.programs.find((p) => p.id === id)?.name
  const count = status.pending.length + status.unpaid.length
  return (
    <section role="alert" aria-label="Séances ratées" className="flex flex-col gap-2 rounded-xl border-2 border-danger bg-danger/10 px-4 py-3">
      <p className="t-headline text-danger">⚠️ {count > 1 ? `${count} séances ratées` : 'Séance ratée'}</p>
      {status.pending.map(({ item, until }) => (
        <p key={`${item.day}-${item.key}`} className="t-subhead">
          <strong>{itemLabel(item.item, name)}</strong> ({shortDate(item.day)}) : rattrape-la d’ici {shortDate(until)} au soir, sinon −{-XP_MISSED} XP Commando
          et un gage.
        </p>
      ))}
      {status.gage > 0 && (
        <p className="t-subhead">
          <strong>Gage à ta prochaine séance : {status.gage} burpees.</strong> Ratée{status.unpaid.length > 1 ? 's' : ''} sans rattrapage sous{' '}
          {CATCH_UP_DAYS * 24} h : −{status.unpaid.length * -XP_MISSED} XP.
        </p>
      )}
      <p className="t-footnote text-muted">
        Grade : {status.grade.name}
        {status.demoted && ' (en baisse)'} · {status.xp} XP Commando
      </p>
    </section>
  )
}

const COMMANDO_TEMPLATES = [COMMANDO_UPPER_ID, COMMANDO_LOWER_ID, COMMANDO_TEST_ID]

type BadgeNavigator = Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> }

/** Pastille rouge sur l'icône de l'appli : le nombre de séances ratées non réglées (si le téléphone le permet). */
export function CommandoBadge() {
  const status = useCommandoStatus()
  const n = status ? status.pending.length + status.unpaid.length : 0
  // Programme activé avant l'arrivée d'une de ses séances (le test, lot 36) : on la crée, une fois.
  const { v1 } = useAppData()
  const { setCommando } = useActions()
  const missing = v1.profile.commando !== undefined && COMMANDO_TEMPLATES.some((id) => !v1.templates.some((t) => t.id === id))
  const asked = useRef(false)
  useEffect(() => {
    if (!missing || asked.current) return
    asked.current = true
    void setCommando(true)
  }, [missing, setCommando])
  useEffect(() => {
    const nav = navigator as BadgeNavigator
    const done = n > 0 ? nav.setAppBadge?.(n) : nav.clearAppBadge?.()
    done?.catch(() => {
      // pas de pastille sur cet appareil : le bandeau suffit
    })
  }, [n])
  return null
}
