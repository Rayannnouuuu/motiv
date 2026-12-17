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
import { COMMANDO_TEST_ID } from './commando'
import type { Plan } from './plan'
import { runOf } from './runs'

export const XP_DONE = 10
export const XP_CAUGHT_UP = 5
export const XP_MISSED = -20
/** Le test toutes les 4 semaines (lot 36) : +30 XP, et +10 par record battu (pompes, tractions, gainage). */
export const XP_TEST = 30
export const XP_RECORD = 10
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
  /** Les tests faits, du plus ancien au plus récent. */
  tests: TestResult[]
  /** Le lundi du prochain test, s'il y en a encore un au plan. */
  nextTest: Day | null
}

/** Un test : le plus de pompes et de tractions en une série, les secondes de gainage. */
export interface TestResult {
  day: Day
  pushUps: number
  pullUps: number
  plankSec: number
}

const TEST_MOVES = { pushUps: 'pompes', pullUps: 'tractions', plankSec: 'gainage' } as const

/** Les tests du programme, d'après les séances « Commando · Test » (la meilleure série de chaque exercice). */
export function testResults(sessions: Session[]): TestResult[] {
  const best = (s: Session, exerciseId: string) =>
    Math.max(0, ...s.blocks.flatMap((b) => b.entries.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.sets.map((x) => x.reps ?? 0))))
  return sessions
    .filter((s) => s.templateId === COMMANDO_TEST_ID)
    .sort((a, b) => (a.day < b.day ? -1 : 1))
    .map((s) => ({ day: s.day, pushUps: best(s, TEST_MOVES.pushUps), pullUps: best(s, TEST_MOVES.pullUps), plankSec: best(s, TEST_MOVES.plankSec) }))
}

type Kind = 'run' | 'strength'

const kindOf = (i: DayItem): Kind | null =>
  i.item.kind === 'strength' ? 'strength' : i.item.kind === 'run' && i.item.runKind !== 'cross' && i.item.runKind !== 'race' ? 'run' : null

/** `extra` : de l'XP Commando venue d'ailleurs, datée (défis du mois, lot 38). */
export function commandoStatus(
  ctx: { plan: Plan; edits: PlanEdits; sessions: Session[] },
  startedOn: Day,
  today: Day,
  extra: { day: Day; delta: number }[] = [],
): CommandoStatus {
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

  // Ce qui fait gagner ou perdre de l'XP, daté : la perte tombe quand le délai de rattrapage est passé.
  const events: { day: Day; delta: number }[] = []
  const pending: CommandoStatus['pending'] = []
  const missed: DayItem[] = []
  let lastDone: Day | null = null
  for (const i of items) {
    const kind = kindOf(i)!
    if (i.done) {
      events.push({ day: i.day, delta: XP_DONE })
      lastDone = i.day
    } else if (!excused(i.day)) {
      // Rattrapée : une séance du même type en plus, le lendemain ou le surlendemain.
      const window = [1, 2].map((n) => addDays(i.day, n)).filter((d) => d <= today)
      const by = window.find((d) => spare(d, kind) > 0)
      if (by) {
        used.set(slotKey(by, kind), (used.get(slotKey(by, kind)) ?? 0) + 1)
        events.push({ day: by, delta: XP_CAUGHT_UP })
        lastDone = by > (lastDone ?? '') ? by : lastDone
      } else if (addDays(i.day, CATCH_UP_DAYS) >= today) {
        pending.push({ item: i, until: addDays(i.day, CATCH_UP_DAYS) })
      } else {
        events.push({ day: addDays(i.day, CATCH_UP_DAYS), delta: XP_MISSED })
        missed.push(i)
      }
    }
  }
  // Les tests : +30 XP, +10 par record battu par rapport aux tests d'avant.
  const tests = testResults(ctx.sessions)
  tests.forEach((t, k) => {
    if (t.day < startedOn || t.day > today) return
    const before = tests.slice(0, k)
    const records = k === 0 ? 0 : (['pushUps', 'pullUps', 'plankSec'] as const).filter((m) => t[m] > Math.max(...before.map((b) => b[m]))).length
    events.push({ day: t.day, delta: XP_TEST + XP_RECORD * records })
  })
  for (const e of extra) if (e.day >= startedOn && e.day <= today) events.push(e)
  let xp = 0
  let best = 0
  for (const e of events.sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : b.delta - a.delta))) {
    xp = Math.max(0, xp + e.delta)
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
    tests,
    nextTest: plan.weeks.flatMap((w) => w.strength.filter((x) => x.programId === COMMANDO_TEST_ID).map((x) => x.day)).find((d) => d >= today) ?? null,
  }
}
