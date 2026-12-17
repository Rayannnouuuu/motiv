import { addDays, weekStart } from './date'
import { SPORT_WEEKLY_SESSIONS, weekGoals } from './streak'
import type { AppData, Day, Domain } from './types'

/**
 * Niveaux (lot 4) : l'XP récompense la progression (records, morceau maîtrisé, semaine réussie, cycle atteint),
 * pas le temps brut. L'XP gagnée avant reste acquise : les niveaux ne peuvent que monter. Plus de défi bloquant.
 */
/**
 * Lot 37 : des niveaux qui arrivent souvent. Le niveau 2 coûte 100 XP, puis chaque niveau 25 XP de plus que le
 * précédent (le 10 est à 1 800 XP au total). Même courbe pour la guitare, le sport et le niveau global.
 */
export const LEVEL_BASE = 100
export const LEVEL_STEP = 25
/** Chaque séance faite rapporte de l'XP (lot 37), en plus des records et des objectifs. Compté pour tout l'historique. */
export const XP_SESSION = 25
export const levelCost = (level: number) => LEVEL_BASE + LEVEL_STEP * (level - 1)

/** Le niveau atteint avec cette XP, l'XP dans ce niveau et ce qu'il coûte. */
export function levelOf(total: number): { level: number; xpInLevel: number; perLevel: number } {
  let level = 1
  let rest = Math.max(0, total)
  while (rest >= levelCost(level)) {
    rest -= levelCost(level)
    level++
  }
  return { level, xpInLevel: rest, perLevel: levelCost(level) }
}
/** Objectif de la semaine tenu, par discipline. */
export const XP_WEEK_GOAL = 100
/** Objectif phare d'un cycle de 6 semaines atteint. */
export const XP_CYCLE_GOAL = 300
/** Premier lundi des objectifs de la semaine : les bonus de semaine comptent à partir de là. */
export const WEEK_XP_FROM: Day = '2026-10-19'

export interface DomainLevel {
  level: number
  xpInLevel: number
  perLevel: number
  total: number
}

export function totalXp(sessions: { xp: number }[]): number {
  return sessions.reduce((t, s) => t + s.xp, 0)
}

export function domainLevel(_domain: Domain, total: number): DomainLevel {
  return { ...levelOf(total), total }
}

export function globalLevel(guitar: number, sport: number): { level: number; xpInLevel: number; perLevel: number } {
  return levelOf(guitar + sport)
}

/** L'XP des séances : celle gagnée à l'enregistrement (records…) et celle de la séance faite. */
const sessionsXp = (sessions: { xp: number }[]) => totalXp(sessions) + XP_SESSION * sessions.length

type Data = Pick<AppData, 'guitarSessions' | 'sportSessions'>

/** Bonus des semaines où l'objectif est tenu, de `WEEK_XP_FROM` à la semaine du jour (comptée si déjà tenue). */
export function weekBonusXp(data: Data, today: Day, sportGoalOf: (monday: Day) => number = () => SPORT_WEEKLY_SESSIONS): Record<Domain, number> {
  const out = { guitar: 0, sport: 0 }
  for (let w = WEEK_XP_FROM; w <= weekStart(today); w = addDays(w, 7)) {
    const g = weekGoals(data, w, sportGoalOf(w))
    if (g.guitar.done >= g.guitar.goal) out.guitar += XP_WEEK_GOAL
    if (g.sport.done >= g.sport.goal) out.sport += XP_WEEK_GOAL
  }
  return out
}

/** L'XP gagnée cette semaine (lundi → aujourd'hui) : séances, records, et l'objectif de la semaine s'il est tenu. */
export function weekXp(data: Data, today: Day, sportGoalOf?: (monday: Day) => number): number {
  const monday = weekStart(today)
  const week = [...data.guitarSessions, ...data.sportSessions].filter((s) => s.day >= monday && s.day <= today)
  const now = weekBonusXp(data, today, sportGoalOf)
  const before = weekBonusXp(data, addDays(monday, -1), sportGoalOf)
  return sessionsXp(week) + now.guitar + now.sport - before.guitar - before.sport
}

/** Niveaux guitare, sport et global. `extra` : XP calculée ailleurs (cycles atteints). */
export function allLevels(data: Data, today: Day, sportGoalOf?: (monday: Day) => number, extra: Record<Domain, number> = { guitar: 0, sport: 0 }) {
  const bonus = weekBonusXp(data, today, sportGoalOf)
  const guitar = domainLevel('guitar', sessionsXp(data.guitarSessions) + bonus.guitar + extra.guitar)
  const sport = domainLevel('sport', sessionsXp(data.sportSessions) + bonus.sport + extra.sport)
  return { guitar, sport, global: globalLevel(guitar.total, sport.total) }
}
