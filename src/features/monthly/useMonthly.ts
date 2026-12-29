import { useMemo } from 'react'
import { useAppData } from '../../data/AppDataContext'
import { latestWeight } from '../../domain/marathon/runs'
import { monthlyResults, monthOf, pausedFor, progressOf, type MonthlyCtx } from '../../domain/monthly'

/** Le défi du mois (lot 38) : celui en cours et sa progression, et les résultats des mois passés. */
export function useMonthly() {
  const { v1, today } = useAppData()
  return useMemo(() => {
    const ctx: MonthlyCtx = {
      sessions: v1.sessions,
      proofs: v1.profile.proofs ?? [],
      weightKg: latestWeight(v1.measurements)?.kg ?? null,
      sickWeeks: v1.profile.marathon?.sickWeeks ?? [],
      strengthPause: v1.profile.marathon?.strengthPause,
    }
    const month = monthOf(today)
    return { month, results: monthlyResults(ctx, today), progress: progressOf(month, ctx, today), paused: pausedFor(month, ctx) }
  }, [v1, today])
}
