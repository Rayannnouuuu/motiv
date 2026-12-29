import { describe, expect, test } from 'vitest'
import type { Proof, Session } from './model'
import { challengeOf, MONTHLY, monthlyResults, monthlyXpEvents, progressOf, type MonthlyCtx } from './monthly'

let id = 0
const session = (day: string, entries: Session['blocks'][number]['entries']): Session => ({
  id: `s${++id}`,
  discipline: 'sport',
  day,
  createdAt: `${day}T18:00:00Z`,
  durationMin: 40,
  isLight: false,
  flowScore: 3,
  desireScore: 3,
  blocks: [{ type: 'main', entries }],
  xp: 0,
})
const pushUps = (day: string, ...sets: number[]) => session(day, [{ exerciseId: 'pompes', sets: sets.map((reps) => ({ reps })) }])
const run = (day: string, km: number) => session(day, [{ exerciseId: 'course', sets: [{ distanceKm: km, durationSec: km * 360 }] }])
const ctx = (over: Partial<MonthlyCtx> = {}): MonthlyCtx => ({ sessions: [], proofs: [], weightKg: 75, sickWeeks: [], ...over })
const photo = (day: string, challenge: string): Proof => ({
  id: `p${++id}`,
  discipline: 'sport',
  kind: 'photo',
  day,
  createdAt: `${day}T20:00:00Z`,
  mime: 'image/jpeg',
  challenge,
})

describe('défi du mois', () => {
  test('imposé : un par mois dans l’ordre, puis on recommence', () => {
    expect(challengeOf('2026-12').id).toBe('pas-50000')
    expect(challengeOf('2027-01').id).toBe('pompes-200')
    expect(challengeOf('2027-02').id).toBe('course-15')
    expect(challengeOf(`2027-${String(MONTHLY.length).padStart(2, '0')}`).id).toBe('pas-50000')
  })

  test('mesuré : 200 pompes dans une seule séance (les séries s’additionnent)', () => {
    const jan = ctx({ sessions: [pushUps('2027-01-05', 50, 50, 20), pushUps('2027-01-12', 60, 50, 50, 40)] })
    expect(progressOf('2027-01', jan, '2027-01-08')).toEqual({ done: false, doneOn: null, value: 120, target: 200 })
    expect(progressOf('2027-01', jan, '2027-01-20')).toMatchObject({ done: true, doneOn: '2027-01-12', value: 200 })
  })

  test('mesuré : une sortie de 15 km ; 100 km dans le mois', () => {
    expect(progressOf('2027-02', ctx({ sessions: [run('2027-02-07', 12), run('2027-02-21', 15.2)] }), '2027-02-28')).toMatchObject({
      done: true,
      doneOn: '2027-02-21',
      value: 15.2,
    })
    const km = ctx({ sessions: Array.from({ length: 11 }, (_, i) => run(`2027-07-${String(i * 2 + 1).padStart(2, '0')}`, 10)) })
    expect(progressOf('2027-07', km, '2027-07-31')).toMatchObject({ done: true, doneOn: '2027-07-19', target: 100 })
  })

  test('mesuré : squat à ton poids de corps × 10 ; sans pesée, rien à calculer', () => {
    const squat = (day: string, loadKg: number, reps: number) => session(day, [{ exerciseId: 'squat', sets: [{ loadKg, reps }] }])
    const mar = ctx({ sessions: [squat('2027-03-04', 70, 10), squat('2027-03-18', 75, 10)] })
    expect(progressOf('2027-03', mar, '2027-03-10')).toMatchObject({ done: false, value: 70, target: 75 })
    expect(progressOf('2027-03', mar, '2027-03-31')).toMatchObject({ done: true, doneOn: '2027-03-18' })
    expect(progressOf('2027-03', { ...mar, weightKg: null }, '2027-03-31')).toMatchObject({ done: false, target: null })
  })

  test('preuve : la photo rattachée au défi du mois le valide', () => {
    expect(progressOf('2026-12', ctx({ proofs: [photo('2026-12-20', '2026-12')] }), '2026-12-31')).toMatchObject({ done: true, doneOn: '2026-12-20' })
    // Une photo de progression ordinaire ne compte pas.
    expect(progressOf('2026-12', ctx({ proofs: [{ ...photo('2026-12-20', 'x'), challenge: undefined }] }), '2026-12-31').done).toBe(false)
  })

  test('résultats : réussi +100 le jour même ; raté −100 le 1er du mois suivant ; semaine malade : pas de perte', () => {
    const results = monthlyResults(ctx({ proofs: [photo('2026-12-20', '2026-12')] }), '2027-02-10')
    expect(results.map((r) => [r.month, r.status])).toEqual([
      ['2026-12', 'done'],
      ['2027-01', 'failed'],
      ['2027-02', 'current'],
    ])
    expect(monthlyXpEvents(results)).toEqual([
      { day: '2026-12-20', delta: 100 },
      { day: '2027-02-01', delta: -100 },
    ])
    expect(monthlyResults(ctx({ sickWeeks: ['2027-01-11'] }), '2027-02-10')[1].status).toBe('excused')
  })

  test('pause muscu (blessure) : un défi de muscu raté ne coûte rien ; les autres, si', () => {
    const pause = { from: '2026-12-28' }
    // Décembre : 50 000 pas → raté ; janvier : 200 pompes (muscu) → excusé ; février : 15 km (course) → raté.
    expect(monthlyResults(ctx({ strengthPause: pause }), '2027-03-10').map((r) => [r.month, r.status])).toEqual([
      ['2026-12', 'failed'],
      ['2027-01', 'excused'],
      ['2027-02', 'failed'],
      ['2027-03', 'current'],
    ])
  })
})
