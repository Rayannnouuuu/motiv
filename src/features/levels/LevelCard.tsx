import { useState } from 'react'
import { useAppData } from '../../data/AppDataContext'
import { weekXp } from '../../domain/levels'
import { Gauge } from '../../ui/Gauge'
import { useSportGoalOf } from '../week/useRhythm'
import { LevelSheet } from './LevelSheet'
import { useLevels } from './useLevels'

/** Le niveau, bien en vue en haut d'Aujourd'hui (lot 37) : la barre d'XP, l'XP de la semaine, ce qu'il reste pour le suivant. */
export function LevelCard() {
  const levels = useLevels()
  const { data, today } = useAppData()
  const sportGoalOf = useSportGoalOf()
  const [open, setOpen] = useState(false)
  const lvl = levels.global
  const week = weekXp(data, today, sportGoalOf)
  return (
    <section aria-label="Niveau" className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
      <div className="flex items-baseline justify-between gap-2">
        <p className="t-title2 font-bold tabular-nums">Niveau {lvl.level}</p>
        <p className="t-subhead font-semibold text-sport tabular-nums">+{week} XP cette semaine</p>
      </div>
      <Gauge value={lvl.xpInLevel} max={lvl.perLevel} color="sport" label={`Niveau ${lvl.level} : ${lvl.xpInLevel} / ${lvl.perLevel} XP`} className="h-3" />
      <div className="flex items-center justify-between gap-2">
        <p className="t-footnote text-muted tabular-nums">
          {lvl.xpInLevel} / {lvl.perLevel} XP · encore {lvl.perLevel - lvl.xpInLevel} pour le niveau {lvl.level + 1}
        </p>
        <button type="button" className="hit tap t-footnote shrink-0 font-semibold text-sport" onClick={() => setOpen(true)}>
          Détails
        </button>
      </div>
      {open && <LevelSheet onClose={() => setOpen(false)} />}
    </section>
  )
}
