import { useMemo } from 'react'
import { useAppData } from '../../data/AppDataContext'
import { EMPTY_EDITS } from '../../domain/dayItems'
import { commandoStatus } from '../../domain/marathon/debuffs'
import { monthlyXpEvents } from '../../domain/monthly'
import { useMonthly } from '../monthly/useMonthly'
import { useMarathon } from './useMarathon'

/** L'état du programme Commando (lot 35) : XP, grade, séances à rattraper et gage ; null hors programme. */
export function useCommandoStatus() {
  const mk = useMarathon()
  const { v1, today } = useAppData()
  const startedOn = v1.profile.commando?.startedOn
  // Défis du mois (lot 38) : +100 réussi, −100 raté, en XP Commando aussi.
  const { results } = useMonthly()
  return useMemo(
    () =>
      mk?.plan && startedOn
        ? commandoStatus({ plan: mk.plan, edits: v1.profile.planEdits ?? EMPTY_EDITS, sessions: v1.sessions }, startedOn, today, monthlyXpEvents(results))
        : null,
    [mk, startedOn, v1, today, results],
  )
}
