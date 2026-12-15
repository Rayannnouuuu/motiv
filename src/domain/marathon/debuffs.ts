/**
 * Débuffs du programme Commando (lot 35) : rater une séance coûte. Tout se recalcule depuis l'historique, rien n'est
 * stocké. Pour chaque séance prévue depuis le début du programme (jusqu'à hier) :
 *   faite le jour même           +10 XP Commando
 *   rattrapée dans les 48 h      +5 XP (moins que le jour même)
 *   encore rattrapable (≤ 48 h)  bandeau rouge et pastille, en attente
 *   ratée pour de bon            −20 XP, le grade peut redescendre, et un gage à la séance suivante
 * Pas de débuff une semaine déclarée malade, ni quand une douleur gèle le plan : on ne punit pas de se soigner.
 */
import { addDays, weekStart } from '../date'
import { itemsOn, type DayItem, type PlanEdits } from '../dayItems'
import type { Session } from '../model'
import type { Day } from '../types'
import type { Plan } from './plan'
import { runOf } from './runs'

export const XP_DONE = 10
export const XP_CAUGHT_UP = 5
export const XP_MISSED = -20
/** Le gage : 25 burpees par séance ratée depuis la dernière séance faite, 100 au plus (pas de quoi se blesser). */
export const GAGE_PER_MISS = 25
export const GAGE_MAX = 100
/** Le délai pour rattraper une séance : le surlendemain compris. */
export const CATCH_UP_DAYS = 2

export const GRADES = [
  { name: 'Recrue', min: 0 },
  { name: 'Soldat', min: 100 },
  { name: 'Caporal', min: 250 },
  { name: 'Sergent', min: 450 },
  { name: 'Adjudant', min: 700 },
  { name: 'Commando', min: 1000 },
] as const

export type Grade = (typeof GRADES)[number]

export const gradeOf = (xp: number): Grade => [...GRADES].reverse().find((g) => xp >= g.min)!

export interface CommandoStatus {
  xp: number
  grade: Grade
  /** Le prochain grade et l'XP qu'il demande ; null au dernier. */
  next: Grade | null
  /** Le grade est sous le meilleur atteint : il a baissé. */
  demoted: boolean
  /** Ratées mais encore rattrapables, avec le dernier jour pour le faire. */
  pending: { item: DayItem; until: Day }[]
  /** Ratées pour de bon depuis la dernière séance faite : elles font le gage. */
  unpaid: DayItem[]
  /** Burpees à ajouter à la prochaine séance. */
  gage: number
}

type Kind = 'run' | 'strength'

const kindOf = (i: DayItem): Kind | null =>
  i.item.kind === 'strength' ? 'strength' : i.item.kind === 'run' && i.item.runKind !== 'cross' && i.item.runKind !== 'race' ? 'run' : null

export function commandoStatus(ctx: { plan: Plan; edits: PlanEdits; sessions: Session[] }, startedOn: Day, today: Day): CommandoStatus {
  const { plan } = ctx
  // Séances faites par jour et par type (une sortie, ou une séance de muscu).
  const doneOn = (day: Day, kind: Kind) =>
    ctx.sessions.filter((s) => s.day === day && s.discipline === 'sport' && (kind === 'run') === (runOf(s) !== null)).length
  const used = new Map<string, number>()
  const slotKey = (day: Day, kind: Kind) => `${day}|${kind}`
  const excused = (day: Day) => {
    const w = plan.weeks.find((x) => day >= x.start && day <= addDays(x.start, 6))
    return !w || w.sick || (plan.frozen !== null && day >= addDays(weekStart(today), -7))
  }

  // Les séances prévues, jour par jour, et ce qui est en trop chaque jour (de quoi rattraper).
  const days: Day[] = []
  for (let d = startedOn; d < today; d = addDays(d, 1)) days.push(d)
  const items = days.flatMap((d) => itemsOn(d, ctx).filter((i) => kindOf(i) !== null))
  // Aujourd'hui compte dans ce qui est prévu : la séance du jour ne rattrape pas celle d'hier.
  const todays = itemsOn(today, ctx).filter((i) => kindOf(i) !== null)
  const planned = (day: Day, kind: Kind) => [...items, ...todays].filter((i) => i.day === day && kindOf(i) === kind).length
  const spare = (day: Day, kind: Kind) => doneOn(day, kind) - planned(day, kind) - (used.get(slotKey(day, kind)) ?? 0)

  let xp = 0
  let best = 0
  const pending: CommandoStatus['pending'] = []
  const missed: DayItem[] = []
  let lastDone: Day | null = null
  for (const i of items) {
    const kind = kindOf(i)!
    if (i.done) {
      xp += XP_DONE
      lastDone = i.day
    } else if (excused(i.day)) {
      continue
    } else {
      // Rattrapée : une séance du même type en plus, le lendemain ou le surlendemain.
      const window = [1, 2].map((n) => addDays(i.day, n)).filter((d) => d <= today)
      const by = window.find((d) => spare(d, kind) > 0)
      if (by) {
        used.set(slotKey(by, kind), (used.get(slotKey(by, kind)) ?? 0) + 1)
        xp += XP_CAUGHT_UP
        lastDone = by > (lastDone ?? '') ? by : lastDone
      } else if (addDays(i.day, CATCH_UP_DAYS) >= today) {
        pending.push({ item: i, until: addDays(i.day, CATCH_UP_DAYS) })
        continue
      } else {
        xp = Math.max(0, xp + XP_MISSED)
        missed.push(i)
      }
    }
    best = Math.max(best, xp)
  }
  // Le gage : les séances ratées pour de bon depuis la dernière séance faite (une séance faite aujourd'hui le paie).
  const doneToday = doneOn(today, 'run') + doneOn(today, 'strength') > 0
  const unpaid = doneToday ? [] : missed.filter((i) => lastDone === null || addDays(i.day, CATCH_UP_DAYS) >= lastDone)
  const grade = gradeOf(xp)
  return {
    xp,
    grade,
    next: GRADES.find((g) => g.min > xp) ?? null,
    demoted: gradeOf(best).min > grade.min,
    pending,
    unpaid,
    gage: Math.min(GAGE_MAX, unpaid.length * GAGE_PER_MISS),
  }
}
