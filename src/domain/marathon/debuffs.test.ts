import { describe, expect, test } from 'vitest'
import { addDays } from '../date'
import { EMPTY_EDITS } from '../dayItems'
import type { Session } from '../model'
import { commandoPlan, commandoProfile, COMMANDO_TEST_ID, COMMANDO_UPPER_ID } from './commando'
import { commandoStatus, GAGE_MAX, gradeOf, XP_RECORD, XP_TEST } from './debuffs'
import { profile } from './fixtures'
import { generatePlan } from './plan'

const MON = '2026-12-14'
const m = profile({
  race: { name: 'Semi', day: '2027-06-13', kind: 'half', goalSec: null },
  startedOn: MON,
  level: { weeklyKm: 20, longestKm: 10, years: 1, chrono: null },
})
const make = (sick: string[] = []) => commandoPlan(generatePlan(commandoProfile({ ...m, sickWeeks: sick }), 75, [], MON), m.race.day)
const plan = make()
const d = (n: number) => addDays(MON, n)

let id = 0
const base = (day: string, blocks: Session['blocks']): Session => ({
  id: `s${++id}`,
  discipline: 'sport',
  day,
  createdAt: `${day}T18:00:00Z`,
  durationMin: 50,
  isLight: false,
  flowScore: 3,
  desireScore: 3,
  blocks,
  xp: 0,
})
const run = (day: string) => base(day, [{ type: 'main', entries: [{ exerciseId: 'course', sets: [{ distanceKm: 6, durationSec: 2400 }] }] }])
const lift = (day: string) => base(day, [])
const status = (sessions: Session[], today: string, p = plan) => commandoStatus({ plan: p, edits: EMPTY_EDITS, sessions }, MON, today)
// Semaine 1 : salle lundi (0) et vendredi (4), course mardi (1), ateliers jeudi (3), sortie longue dimanche (6).
const fullWeek = (w = 0) => [lift(d(7 * w)), run(d(7 * w + 1)), run(d(7 * w + 3)), lift(d(7 * w + 4)), run(d(7 * w + 6))]

describe('débuffs du programme Commando', () => {
  test('tout fait le jour même : +10 XP par séance, rien à rattraper, pas de gage', () => {
    const s = status(fullWeek(), d(7))
    expect(s).toMatchObject({ xp: 50, pending: [], unpaid: [], gage: 0, demoted: false })
    expect(s.grade.name).toBe('Recrue')
    expect(s.next).toMatchObject({ name: 'Soldat', min: 100 })
  })

  test('ratée hier : à rattraper jusqu’au surlendemain (bandeau), pas encore de perte', () => {
    const s = status([], d(1))
    expect(s.pending).toEqual([{ item: expect.objectContaining({ day: MON, item: expect.objectContaining({ programId: COMMANDO_UPPER_ID }) }), until: d(2) }])
    expect(s.xp).toBe(0)
    expect(s.gage).toBe(0)
  })

  test('rattrapée dans les 48 h : +5 XP au lieu de +10 ; la séance du jour ne compte pas deux fois', () => {
    // Muscu de lundi faite mardi (en plus de la sortie de mardi).
    expect(status([lift(d(1)), run(d(1))], d(2)).xp).toBe(15)
    // La sortie de mardi ne rattrape pas la séance de lundi : ce n'est pas le même type.
    expect(status([run(d(1))], d(2)).pending).toHaveLength(1)
  })

  test('ratée pour de bon : −20 XP, et 25 burpees de gage à la séance suivante, payés dès qu’une séance est faite', () => {
    const before = [...fullWeek(0), ...fullWeek(1)] // 100 XP : Soldat
    const s = status([...before, run(d(15))], d(17)) // lundi de la semaine 3 raté, mardi fait
    expect(s.xp).toBe(100 - 20 + 10)
    expect(s.unpaid.map((i) => i.day)).toEqual([d(14)])
    expect(s.gage).toBe(25)
    expect(s.grade.name).toBe('Recrue')
    expect(s.demoted).toBe(true)
    // Une séance faite après : le gage est payé.
    expect(status([...before, run(d(15)), run(d(17))], d(18)).gage).toBe(0)
  })

  test('le gage plafonne à 100 burpees', () => {
    expect(status([], d(20)).gage).toBe(GAGE_MAX)
  })

  test('semaine malade : rien ne se perd', () => {
    const sick = make([MON])
    expect(status([], d(6), sick)).toMatchObject({ xp: 0, pending: [], unpaid: [], gage: 0 })
  })

  test('grades : Recrue, Soldat à 100 XP, Commando à 1000', () => {
    expect(gradeOf(99).name).toBe('Recrue')
    expect(gradeOf(100).name).toBe('Soldat')
    expect(gradeOf(1000).name).toBe('Commando')
  })

  test('tests : +30 XP, +10 par record battu ; le prochain test est annoncé', () => {
    const test = (day: string, push: number, pull: number, plank: number): Session => ({
      ...lift(day),
      templateId: COMMANDO_TEST_ID,
      blocks: [
        {
          type: 'main',
          entries: [
            { exerciseId: 'pompes', sets: [{ reps: push }] },
            { exerciseId: 'tractions', sets: [{ reps: pull }] },
            { exerciseId: 'gainage', sets: [{ reps: plank }] },
          ],
        },
      ],
    })
    const first = plan.weeks.find((w) => w.strength.some((s) => s.programId === COMMANDO_TEST_ID))!
    const second = plan.weeks.filter((w) => w.strength.some((s) => s.programId === COMMANDO_TEST_ID))[1]
    expect(status([], MON).nextTest).toBe(first.start)
    const one = status([test(first.start, 25, 6, 60)], addDays(first.start, 1))
    const two = status([test(first.start, 25, 6, 60), test(second.start, 30, 6, 75)], addDays(second.start, 1))
    expect(one.tests).toEqual([{ day: first.start, pushUps: 25, pullUps: 6, plankSec: 60 }])
    // Le test compte aussi comme la séance du lundi (+10), puis +30 ; au 2e test, 2 records battus (pompes, gainage) : +20.
    expect(one.xp).toBe(10 + XP_TEST)
    const same = status([test(first.start, 25, 6, 60), test(second.start, 25, 6, 60)], addDays(second.start, 1))
    expect(two.xp - same.xp).toBe(2 * XP_RECORD)
    expect(two.nextTest).toBe(plan.weeks.filter((w) => w.strength.some((s) => s.programId === COMMANDO_TEST_ID))[2].start)
  })
})
