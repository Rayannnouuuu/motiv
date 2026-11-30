import { useState } from 'react'
import { useActions, useAppData } from '../../data/AppDataContext'
import { feasibility } from '../../domain/marathon/feasibility'
import { restartPlan } from '../../domain/marathon/plan'
import { doneRuns } from '../../domain/marathon/runs'
import { Button } from '../../ui/Button'
import { km } from './format'
import type { useMarathon } from './useMarathon'

type Marathon = NonNullable<ReturnType<typeof useMarathon>>

/**
 * Repartir de zéro aujourd'hui (lot 29, remonté au lot 32) : la semaine 1 du plan devient cette semaine, au niveau du
 * moment. Un toucher, puis une confirmation qui dit le niveau de départ. L'historique ne bouge pas.
 */
export function RestartPlan({ mk }: { mk: Marathon }) {
  const { v1 } = useAppData()
  const { saveMarathon } = useActions()
  const [confirming, setConfirming] = useState(false)
  const [saving, setSaving] = useState(false)
  const next = restartPlan(mk.m, doneRuns(v1.sessions), mk.today)
  if (!feasibility(next, mk.weight, mk.today).ok) return null
  if (!confirming)
    return (
      <button type="button" className="hit tap t-subhead self-start font-semibold text-sport" onClick={() => setConfirming(true)}>
        Repartir de zéro aujourd’hui
      </button>
    )
  return (
    <div className="animate-rise flex flex-col gap-3 rounded-xl bg-fill p-4">
      <p className="t-subhead text-center">
        Repartir de zéro aujourd’hui ? Le plan reprend à la semaine 1 cette semaine, avec {km(next.level.weeklyKm)} par semaine et une sortie longue de{' '}
        {km(next.level.longestKm)}. Tes sorties restent dans l’historique.
      </p>
      <div className="flex gap-2">
        <Button variant="ghost" tone="sport" onClick={() => setConfirming(false)}>
          Annuler
        </Button>
        <Button
          tone="sport"
          className="flex-1"
          disabled={saving}
          onClick={() => {
            setSaving(true)
            void saveMarathon(next).finally(() => {
              setSaving(false)
              setConfirming(false)
            })
          }}
        >
          Repartir de zéro
        </Button>
      </div>
    </div>
  )
}
