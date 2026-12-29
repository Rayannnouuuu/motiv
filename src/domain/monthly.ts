/**
 * Défi du mois (lot 38) : chaque mois, l'appli impose un défi exigeant, sans possibilité de le changer. Validé tout
 * seul quand l'appli le mesure (pompes, tractions, course, séances, charges), sinon avec une photo de preuve.
 * Réussi : +100 XP (niveau) et +100 XP Commando. Raté à la fin du mois : −100 XP Commando, et le bandeau rouge tout le
 * mois suivant. Pas de perte un mois où une semaine est déclarée malade. Rien n'est stocké en plus des preuves.
 */
import { addDays } from './date'
import { doneRuns, runOf } from './marathon/runs'
import type { Proof, Session } from './model'
import type { Day } from './types'

/** Premier mois des défis. */
export const MONTHLY_FROM = '2026-12'
export const XP_MONTHLY = 100

export type MonthlyCheck =
  /** Répétitions d'un exercice dans une seule séance. */
  | { kind: 'reps'; exerciseId: string; reps: number }
  /** Une sortie d'au moins tant de km. */
  | { kind: 'longRun'; km: number }
  /** Km de course dans le mois. */
  | { kind: 'monthKm'; km: number }
  /** Séances de sport dans le mois. */
  | { kind: 'sessions'; count: number }
  /** Une série à tant de fois ton poids de corps, pour tant de répétitions. */
  | { kind: 'relative'; exerciseId: string; ratio: number; reps: number }
  /** Une photo de preuve. */
  | { kind: 'proof' }

export interface MonthlyChallenge {
  id: string
  title: string
  detail: string
  check: MonthlyCheck
}

/** Dans l'ordre où ils tombent, un par mois, puis on recommence. */
export const MONTHLY: MonthlyChallenge[] = [
  {
    id: 'pas-50000',
    title: '50 000 pas en une journée',
    detail: 'Une journée entière à marcher (environ 35 km). Photo du compteur de pas du téléphone ou de la montre à la fin.',
    check: { kind: 'proof' },
  },
  {
    id: 'pompes-200',
    title: '200 pompes en une séance',
    detail: 'Dans une seule séance de muscu, autant de séries qu’il faut. Note-les dans la séance.',
    check: { kind: 'reps', exerciseId: 'pompes', reps: 200 },
  },
  {
    id: 'course-15',
    title: '15 km d’une traite',
    detail: 'Une sortie de 15 km au moins, sans t’arrêter, à ton allure.',
    check: { kind: 'longRun', km: 15 },
  },
  {
    id: 'squat-poids',
    title: 'Squat : ton poids de corps × 10',
    detail: 'Une série de 10 squats avec une barre chargée à ton poids de corps (ta dernière pesée). Note-la dans une séance.',
    check: { kind: 'relative', exerciseId: 'squat', ratio: 1, reps: 10 },
  },
  {
    id: 'seances-20',
    title: '20 séances dans le mois',
    detail: 'Course, muscu, ateliers : 20 séances de sport enregistrées avant la fin du mois.',
    check: { kind: 'sessions', count: 20 },
  },
  {
    id: 'tractions-50',
    title: '50 tractions en une séance',
    detail: 'Dans une seule séance de muscu, autant de séries qu’il faut. Note-les dans la séance.',
    check: { kind: 'reps', exerciseId: 'tractions', reps: 50 },
  },
  {
    id: 'demi-murph',
    title: 'Le demi-Murph',
    detail: '800 m de course, 50 tractions, 100 pompes, 150 squats, 800 m de course, d’affilée (découpe les séries comme tu veux). Photo du chrono à la fin.',
    check: { kind: 'proof' },
  },
  {
    id: 'km-100',
    title: '100 km de course dans le mois',
    detail: 'Toutes tes sorties du mois comptent.',
    check: { kind: 'monthKm', km: 100 },
  },
  {
    id: 'developpe-poids',
    title: 'Développé couché : ton poids de corps × 3',
    detail: 'Une série de 3 au développé couché avec ton poids de corps sur la barre (ta dernière pesée), avec quelqu’un pour parer.',
    check: { kind: 'relative', exerciseId: 'developpe-couche', ratio: 1, reps: 3 },
  },
]

/** « 2026-12 » */
export const monthOf = (day: Day) => day.slice(0, 7)
export const firstDay = (month: string): Day => `${month}-01`
export const nextMonth = (month: string): string => {
  const [y, m] = month.split('-').map(Number)
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`
}
const lastDay = (month: string): Day => addDays(firstDay(nextMonth(month)), -1)

/** Le défi imposé d'un mois. */
export function challengeOf(month: string): MonthlyChallenge {
  const [y, m] = month.split('-').map(Number)
  const [y0, m0] = MONTHLY_FROM.split('-').map(Number)
  const n = (y - y0) * 12 + (m - m0)
  return MONTHLY[((n % MONTHLY.length) + MONTHLY.length) % MONTHLY.length]
}

export interface MonthlyCtx {
  sessions: Session[]
  proofs: Proof[]
  /** Dernière pesée (pour les défis à ton poids de corps). */
  weightKg: number | null
  /** Semaines déclarées malades (lundis). */
  sickWeeks: Day[]
  /** Pause muscu (blessure) : un défi de muscu ne coûte rien un mois où elle a compté. */
  strengthPause?: { from: Day; to?: Day }
}

const STRENGTH_CHECKS: MonthlyCheck['kind'][] = ['reps', 'relative']

/** Le défi du mois est de la muscu et la pause muscu (blessure) a compté pendant ce mois. */
export function pausedFor(month: string, ctx: MonthlyCtx): boolean {
  const p = ctx.strengthPause
  return (
    p !== undefined && STRENGTH_CHECKS.includes(challengeOf(month).check.kind) && p.from <= lastDay(month) && (p.to === undefined || p.to > firstDay(month))
  )
}

export interface MonthlyProgress {
  done: boolean
  /** Le jour où il a été réussi. */
  doneOn: Day | null
  /** Où tu en es, quand l'appli le mesure (meilleure séance, total du mois). */
  value: number | null
  target: number | null
}

const repsIn = (s: Session, exerciseId: string) =>
  s.blocks.flatMap((b) => b.entries.filter((e) => e.exerciseId === exerciseId)).reduce((t, e) => t + e.sets.reduce((u, x) => u + (x.reps ?? 0), 0), 0)

/** Où en est le défi d'un mois (jusqu'à `today`). */
export function progressOf(month: string, ctx: MonthlyCtx, today: Day): MonthlyProgress {
  const c = challengeOf(month).check
  const end = today < lastDay(month) ? today : lastDay(month)
  const inMonth = (d: Day) => d >= firstDay(month) && d <= end
  const sessions = ctx.sessions.filter((s) => s.discipline === 'sport' && inMonth(s.day)).sort((a, b) => (a.day < b.day ? -1 : 1))
  const firstWhere = (ok: (s: Session) => boolean) => sessions.find(ok)?.day ?? null
  switch (c.kind) {
    case 'reps': {
      const best = Math.max(0, ...sessions.map((s) => repsIn(s, c.exerciseId)))
      const doneOn = firstWhere((s) => repsIn(s, c.exerciseId) >= c.reps)
      return { done: doneOn !== null, doneOn, value: best, target: c.reps }
    }
    case 'longRun': {
      const best = Math.max(0, ...sessions.map((s) => runOf(s)?.km ?? 0))
      const doneOn = firstWhere((s) => (runOf(s)?.km ?? 0) >= c.km)
      return { done: doneOn !== null, doneOn, value: best, target: c.km }
    }
    case 'monthKm': {
      let total = 0
      let doneOn: Day | null = null
      for (const r of doneRuns(sessions)) {
        total += r.km
        if (doneOn === null && total >= c.km) doneOn = r.day
      }
      return { done: doneOn !== null, doneOn, value: Math.round(total * 10) / 10, target: c.km }
    }
    case 'sessions': {
      const doneOn = sessions[c.count - 1]?.day ?? null
      return { done: doneOn !== null, doneOn, value: sessions.length, target: c.count }
    }
    case 'relative': {
      if (ctx.weightKg === null) return { done: false, doneOn: null, value: null, target: null }
      const need = Math.ceil(ctx.weightKg * c.ratio)
      const ok = (s: Session) =>
        s.blocks.some((b) => b.entries.some((e) => e.exerciseId === c.exerciseId && e.sets.some((x) => (x.loadKg ?? 0) >= need && (x.reps ?? 0) >= c.reps)))
      const doneOn = firstWhere(ok)
      const best = Math.max(
        0,
        ...sessions.flatMap((s) =>
          s.blocks.flatMap((b) =>
            b.entries.filter((e) => e.exerciseId === c.exerciseId).flatMap((e) => e.sets.filter((x) => (x.reps ?? 0) >= c.reps).map((x) => x.loadKg ?? 0)),
          ),
        ),
      )
      return { done: doneOn !== null, doneOn, value: best, target: need }
    }
    case 'proof': {
      const proof = ctx.proofs.filter((p) => p.challenge === month && inMonth(p.day)).sort((a, b) => (a.day < b.day ? -1 : 1))[0]
      return { done: proof !== undefined, doneOn: proof?.day ?? null, value: null, target: null }
    }
  }
}

export interface MonthResult {
  month: string
  challenge: MonthlyChallenge
  /** `current` : le mois en cours, pas encore fini. `excused` : raté un mois avec une semaine malade. */
  status: 'done' | 'failed' | 'current' | 'excused'
  doneOn: Day | null
}

/** Les défis depuis le premier mois jusqu'au mois en cours. */
export function monthlyResults(ctx: MonthlyCtx, today: Day): MonthResult[] {
  const out: MonthResult[] = []
  for (let m = MONTHLY_FROM; m <= monthOf(today); m = nextMonth(m)) {
    const p = progressOf(m, ctx, today)
    const sick = ctx.sickWeeks.some((w) => w <= lastDay(m) && addDays(w, 6) >= firstDay(m))
    const status = p.done ? 'done' : m === monthOf(today) ? 'current' : sick || pausedFor(m, ctx) ? 'excused' : 'failed'
    out.push({ month: m, challenge: challengeOf(m), status, doneOn: p.doneOn })
  }
  return out
}

/** L'XP des défis : +100 le jour réussi ; −100 (XP Commando seulement) le 1er du mois suivant s'il est raté. */
export function monthlyXpEvents(results: MonthResult[]): { day: Day; delta: number }[] {
  return results.flatMap((r) =>
    r.status === 'done' ? [{ day: r.doneOn!, delta: XP_MONTHLY }] : r.status === 'failed' ? [{ day: firstDay(nextMonth(r.month)), delta: -XP_MONTHLY }] : [],
  )
}
