import { expect, test } from 'vitest'
import { g, ss } from '../test/factories'
import { allLevels, domainLevel, globalLevel, levelOf, weekBonusXp, weekXp, XP_SESSION, XP_WEEK_GOAL } from './levels'

test('niveaux rapides : 100 XP pour le niveau 2, puis 25 de plus à chaque niveau', () => {
  expect(domainLevel('guitar', 0)).toEqual({ level: 1, xpInLevel: 0, perLevel: 100, total: 0 })
  // 100 (→ 2) + 125 (→ 3) = 225 : niveau 3, et 25 XP de plus.
  expect(domainLevel('sport', 250)).toEqual({ level: 3, xpInLevel: 25, perLevel: 150, total: 250 })
  // 1 300 XP : 1 225 pour atteindre le niveau 8, 75 de plus.
  expect(globalLevel(700, 600)).toEqual({ level: 8, xpInLevel: 75, perLevel: 275 })
  // Le niveau 10 : 1 800 XP au total.
  expect(levelOf(1799).level).toBe(9)
  expect(levelOf(1800)).toEqual({ level: 10, xpInLevel: 0, perLevel: 325 })
})

test('chaque séance faite rapporte de l’XP, même sans record', () => {
  const levels = allLevels({ guitarSessions: [], sportSessions: [ss([], '2026-09-01', 'p', 0), ss([], '2026-09-03', 'p', 0)] }, '2026-09-05')
  expect(levels.sport.total).toBe(2 * XP_SESSION)
})

test('objectif de la semaine tenu : +100 par discipline, à partir de la semaine du 19 oct.', () => {
  const guitar = ['19', '20', '21', '22', '23'].map((d) => g(`2026-10-${d}`, 30))
  const sport = ['19', '20', '21'].map((d) => ss([], `2026-10-${d}`))
  // Semaine d'avant le lot 4 : rien.
  const before = ['12', '13', '14', '15', '16'].map((d) => g(`2026-10-${d}`, 30))
  expect(weekBonusXp({ guitarSessions: [...before, ...guitar], sportSessions: sport }, '2026-10-24')).toEqual({ guitar: XP_WEEK_GOAL, sport: XP_WEEK_GOAL })
  // Objectif sport du plan plus haut : pas tenu.
  expect(weekBonusXp({ guitarSessions: guitar, sportSessions: sport }, '2026-10-24', () => 5).sport).toBe(0)
})

test('XP acquise gardée : la somme des séances, plus les bonus', () => {
  const sessions = [g('2026-10-01', 60, [], 900)]
  const levels = allLevels({ guitarSessions: sessions, sportSessions: [ss([], '2026-10-01', 'p', 300)] }, '2026-10-20')
  expect(levels.guitar).toMatchObject({ total: 900 + XP_SESSION })
  expect(levels.sport).toMatchObject({ total: 300 + XP_SESSION })
  expect(levels.global).toEqual(levelOf(900 + 300 + 2 * XP_SESSION))
})

test('XP de la semaine : séances de lundi à aujourd’hui (+25 chacune, + leurs records), et l’objectif s’il est tenu', () => {
  const sport = [ss([], '2026-10-16', 'p', 40), ss([], '2026-10-19', 'p', 20), ss([], '2026-10-20', 'p', 0), ss([], '2026-10-21', 'p', 0)]
  // Semaine du 19 : 3 séances (75) + 20 de record + objectif sport tenu (3 séances) 100.
  expect(weekXp({ guitarSessions: [], sportSessions: sport }, '2026-10-21')).toBe(3 * XP_SESSION + 20 + XP_WEEK_GOAL)
})
