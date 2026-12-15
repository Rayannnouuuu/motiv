import { useMemo } from 'react'
import { useAppData } from '../../data/AppDataContext'
import { EMPTY_EDITS } from '../../domain/dayItems'
import { commandoStatus } from '../../domain/marathon/debuffs'
import { useMarathon } from './useMarathon'

/** L'état du programme Commando (lot 35) : XP, grade, séances à rattraper et gage ; null hors programme. */
export function useCommandoStatus() {
  const mk = useMarathon()
  const { v1, today } = useAppData()
  const startedOn = v1.profile.commando?.startedOn
  return useMemo(
    () =>
      mk?.plan && startedOn ? commandoStatus({ plan: mk.plan, edits: v1.profile.planEdits ?? EMPTY_EDITS, sessions: v1.sessions }, startedOn, today) : null,
    [mk, startedOn, v1, today],
  )
}
