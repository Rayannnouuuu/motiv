import { describe, expect, test } from 'vitest'
import { addDays } from '../date'
import { COMMANDO_LOWER_ID, COMMANDO_TEST_ID, COMMANDO_UPPER_ID, commandoPlan, commandoProfile } from './commando'
import { profile } from './fixtures'
import { generatePlan, HARD_KINDS, RULES } from './plan'

// Un semi mi-juin, 20 km par semaine au départ.
const TODAY = '2026-12-14'
const m = profile({
  race: { name: 'Semi', day: '2027-06-13', kind: 'half', goalSec: null },
  startedOn: TODAY,
  level: { weeklyKm: 20, longestKm: 10, years: 1, chrono: null },
})
const plan = commandoPlan(generatePlan(commandoProfile(m), 75, [], TODAY), m.race.day)
const weekday = (start: string, d: string) => ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'][Math.round((Date.parse(d) - Date.parse(start)) / 864e5)]

describe('programme Commando', () => {
  test('semaine type : salle lundi et vendredi, course mardi, ateliers jeudi, sortie longue dimanche ; mercredi et samedi libres', () => {
    for (const w of plan.weeks.filter((x) => x.phase !== 'taper' && !x.deload)) {
      expect(w.runs.map((r) => `${weekday(w.start, r.day)} ${r.kind === 'commando' || r.kind === 'long' ? r.kind : 'course'}`)).toEqual([
        'mar course',
        'jeu commando',
        'dim long',
      ])
      expect(w.strength.map((s) => `${weekday(w.start, s.day)} ${s.programId}`)).toEqual([`lun ${COMMANDO_UPPER_ID}`, `ven ${COMMANDO_LOWER_ID}`])
    }
  })

  test('5 jours au plus, jamais deux séances le même jour', () => {
    for (const w of plan.weeks) {
      const days = [...w.runs.map((r) => r.day), ...w.strength.map((s) => s.day)]
      expect(new Set(days).size).toBe(days.length)
      expect(days.length).toBeLessThanOrEqual(5)
    }
  })

  test('la séance dure du plan va le mardi', () => {
    for (const w of plan.weeks) for (const r of w.runs.filter((x) => HARD_KINDS.has(x.kind))) expect(weekday(w.start, r.day)).toBe('mar')
  })

  test('les ateliers grossissent avec le programme, et s’allègent en semaine allégée', () => {
    const ateliers = (i: number) => plan.weeks[i].runs.find((r) => r.kind === 'commando')!
    const first = ateliers(0)
    const late = ateliers(plan.weeks.findIndex((w) => w.phase === 'specific' && !w.deload))
    const count = (r: typeof first) => r.segments.filter((s) => s.pace === 'station').length
    expect(first.segments[1]).toMatchObject({ label: 'Footing', pace: 'easy' })
    expect(first.segments.find((s) => s.pace === 'station')!.label).toMatch(/^Atelier 1\/3 : 15 pompes · 20 squats · 8 burpees · 30 s de gainage$/)
    expect(count(late)).toBeGreaterThan(count(first))
    const deload = plan.weeks.find((w) => w.deload && w.index > 8)!
    const before = plan.weeks[deload.index - 1]
    expect(count(deload.runs.find((r) => r.kind === 'commando')!)).toBeLessThan(count(before.runs.find((r) => r.kind === 'commando')!))
    // Semaine allégée : le test le lundi (à fond), le bas du corps léger le vendredi.
    expect(deload.strength.map((s) => [weekday(deload.start, s.day), s.programId, s.light])).toEqual([
      ['lun', COMMANDO_TEST_ID, false],
      ['ven', COMMANDO_LOWER_ID, true],
    ])
  })

  test('affûtage : salle haut du corps légère la 1re semaine, puis plus rien ; pas de salle les 10 derniers jours', () => {
    const taper = plan.weeks.filter((w) => w.phase === 'taper')
    expect(taper[0].strength).toEqual([expect.objectContaining({ programId: COMMANDO_UPPER_ID, light: true })])
    for (const w of taper.slice(1)) expect(w.strength).toEqual([])
    const last = addDays(m.race.day, -(RULES.noStrengthDays + 1))
    expect(plan.weeks.flatMap((w) => w.strength).every((s) => s.day <= last)).toBe(true)
    expect(plan.weeks.at(-1)!.runs.at(-1)).toMatchObject({ kind: 'race', day: m.race.day })
  })

  test('un test toutes les 4 semaines, le lundi des semaines allégées', () => {
    const tests = plan.weeks.filter((w) => w.strength.some((s) => s.programId === COMMANDO_TEST_ID))
    expect(tests.length).toBeGreaterThanOrEqual(4)
    expect(tests.every((w) => w.deload)).toBe(true)
    tests.slice(1).forEach((w, k) => expect(w.index - tests[k].index).toBe(4))
  })
})

describe('programme Commando en reprise (lot 39)', () => {
  const r = commandoPlan(generatePlan(commandoProfile({ ...m, reprise: TODAY }), 75, [], TODAY), m.race.day)
  const name = (w: (typeof r.weeks)[number]) => [
    ...w.runs.map((x) => `${weekday(w.start, x.day)} ${x.kind}`),
    ...w.strength.map((s) => `${weekday(w.start, s.day)} ${s.programId}${s.light ? ' léger' : ''}`),
  ]

  test('1re semaine : haut du corps léger, course facile, pas d’ateliers ni de jambes', () => {
    const w = r.weeks[0]
    expect(w.runs.some((x) => x.kind === 'commando')).toBe(false)
    expect(w.strength).toEqual([expect.objectContaining({ programId: COMMANDO_UPPER_ID, light: true })])
  })

  test('2e semaine : ateliers allégés et bas du corps léger', () => {
    expect(name(r.weeks[1])).toEqual(expect.arrayContaining(['jeu commando', `lun ${COMMANDO_UPPER_ID} léger`, `ven ${COMMANDO_LOWER_ID} léger`]))
    const ateliers = r.weeks[1].runs.find((x) => x.kind === 'commando')!
    expect(ateliers.segments.filter((s) => s.pace === 'station')).toHaveLength(3)
  })
})

describe('pause muscu (blessure, lot 39)', () => {
  const paused = commandoPlan(generatePlan(commandoProfile({ ...m, strengthPause: { from: TODAY } }), 75, [], TODAY), m.race.day)

  test('plus aucune séance de salle, et des ateliers sans les mains', () => {
    for (const w of paused.weeks) expect(w.strength).toEqual([])
    const ateliers = paused.weeks[0].runs.find((r) => r.kind === 'commando')!
    expect(ateliers.segments.find((s) => s.pace === 'station')!.label).toMatch(/fentes · \d+ squats · \d+ squats sautés · \d+ s de chaise contre un mur$/)
    expect(ateliers.detail).not.toMatch(/pompes|burpees|gainage/)
  })

  test('coupée : la salle revient à partir de la semaine où elle est coupée', () => {
    const until = addDays(TODAY, 28)
    const back = commandoPlan(generatePlan(commandoProfile({ ...m, strengthPause: { from: TODAY, to: until } }), 75, [], TODAY), m.race.day)
    expect(back.weeks[0].strength).toEqual([])
    expect(back.weeks.find((w) => w.start === until)!.strength.length).toBeGreaterThan(0)
  })
})
