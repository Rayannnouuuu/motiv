/**
 * Programme Commando (lot 34) : une option du plan, à la place de la muscu Push / Pull / Legs. 5 jours :
 *   lundi    salle, haut du corps
 *   mardi    la séance dure du plan de course (fractionné, seuil, allure course)
 *   jeudi    les ateliers : footing coupé d'ateliers au poids du corps (pompes, squats, burpees, gainage)
 *   vendredi salle, bas du corps (pas la veille de la sortie longue : samedi est libre)
 *   dimanche la sortie longue du plan
 * Mercredi et samedi : repos. La course reste celle du plan de ta course (semi ou marathon) : on la génère sur
 * mardi, jeudi et dimanche, puis le jeudi devient les ateliers. Rien n'est stocké : tout se recalcule.
 */
import { addDays } from '../date'
import type { Day } from '../types'
import { HARD_KINDS, RULES, type Plan, type PlannedRun, type PlannedStrength, type Segment } from './plan'
import type { MarathonProfile, Weekday } from './profile'
import type { RunnerMove } from './strength'

export const COMMANDO_UPPER_ID = 'commando-haut'
export const COMMANDO_LOWER_ID = 'commando-bas'
/** Le test toutes les 4 semaines (lot 36), le lundi des semaines allégées : à la place du haut du corps. */
export const COMMANDO_TEST_ID = 'commando-test'
export const COMMANDO_NAMES = { upper: 'Commando · Haut du corps', lower: 'Commando · Bas du corps', test: 'Commando · Test' } as const

/** Le test : une série chacun, le plus possible (le gainage se note en secondes tenues). */
export const COMMANDO_TEST_MOVES: RunnerMove[] = [
  { movementId: 'pompes', name: 'Pompes (le plus possible)', sets: 1, reps: 30 },
  { movementId: 'tractions', name: 'Tractions (le plus possible)', sets: 1, reps: 8 },
  { movementId: 'gainage', name: 'Gainage (secondes tenues)', sets: 1, reps: 60 },
]

/** Jours de course du programme : mardi, jeudi, dimanche (sortie longue). */
const RUN_DAYS: Weekday[] = [1, 3, 6]
const UPPER_DAY = 0
const LOWER_DAY = 4

/** Les deux séances de salle : force et volume, charges qui montent avec la double progression. */
export const COMMANDO_MOVES: Record<'upper' | 'lower', RunnerMove[]> = {
  upper: [
    { movementId: 'developpe-couche', name: 'Développé couché', sets: 4, reps: 6 },
    { movementId: 'tractions', name: 'Tractions', sets: 4, reps: 8 },
    { movementId: 'developpe-militaire', name: 'Développé militaire', sets: 3, reps: 8 },
    { movementId: 'rowing-barre', name: 'Rowing barre', sets: 4, reps: 8 },
    { movementId: 'dips', name: 'Dips', sets: 3, reps: 12 },
    { movementId: 'pompes', name: 'Pompes', sets: 2, reps: 25 },
    { movementId: 'crunchs', name: 'Crunchs', sets: 3, reps: 20 },
  ],
  lower: [
    { movementId: 'squat', name: 'Squat', sets: 4, reps: 6 },
    { movementId: 'souleve-de-terre-roumain', name: 'Soulevé de terre roumain', sets: 3, reps: 8 },
    { movementId: 'fentes', name: 'Fentes', sets: 3, reps: 10 },
    { movementId: 'hip-thrust', name: 'Hip thrust', sets: 3, reps: 10 },
    { movementId: 'sauts-pieds-joints', name: 'Sauts pieds joints', sets: 3, reps: 8 },
    { movementId: 'mollets-debout', name: 'Mollets debout', sets: 3, reps: 15 },
    { movementId: 'dead-bug', name: 'Dead bug', sets: 3, reps: 12 },
  ],
}

/** Le profil de course recalé sur les jours du programme : la course est générée sur mardi, jeudi et dimanche. */
export const commandoProfile = (m: MarathonProfile): MarathonProfile => ({ ...m, constraints: { ...m.constraints, days: RUN_DAYS, longRunDay: 6 } })

/** Ateliers : nombre, puis pompes, squats, burpees et secondes de gainage par atelier. Ils grossissent avec le programme. */
const ATELIERS: [number, number, number, number, number][] = [
  [3, 15, 20, 8, 30],
  [4, 15, 20, 10, 45],
  [4, 20, 25, 10, 45],
  [5, 20, 30, 12, 60],
  [5, 25, 30, 15, 60],
  [6, 25, 40, 15, 75],
  [6, 30, 40, 20, 90],
]

/**
 * La séance des ateliers : `t` l'avancée dans le programme (0 → 1 au pic), deux crans de moins en semaine allégée
 * ou en affûtage. Le footing se partage entre les ateliers, à l'allure facile.
 */
export function commandoRun(day: Day, km: number, t: number, lighter: boolean, easySec: number, wristFree = false): PlannedRun {
  const i = Math.min(ATELIERS.length - 1, Math.floor((t / 0.85) * ATELIERS.length))
  const [n, push, squat, burpee, plank] = ATELIERS[Math.max(0, lighter ? i - 2 : i)]
  // Poignet blessé (pause muscu) : rien sur les mains. Fentes à la place des pompes, squats sautés à la place des burpees,
  // chaise contre un mur à la place du gainage.
  const what = wristFree
    ? `${push} fentes · ${squat} squats · ${burpee} squats sautés · ${plank} s de chaise contre un mur`
    : `${push} pompes · ${squat} squats · ${burpee} burpees · ${plank} s de gainage`
  const warm = 10 * 60
  const cool = 5 * 60
  const foot = Math.max(180, Math.round((km * easySec - warm - cool) / n / 30) * 30)
  // Durée d'un atelier : environ 2 s par pompe et par squat, 4 s par burpee, le gainage, et 30 s pour passer de l'un à l'autre.
  const station = push * 2 + squat * 2 + burpee * 4 + plank + 30
  const segments: Segment[] = [
    { label: 'Échauffement', sec: warm, pace: 'easy' },
    ...Array.from({ length: n }, (_, k) => [
      { label: 'Footing', sec: foot, pace: 'easy' as const },
      { label: `Atelier ${k + 1}/${n} : ${what}`, sec: station, pace: 'station' as const },
    ]).flat(),
    { label: 'Retour au calme', sec: cool, pace: 'easy' },
  ]
  return {
    day,
    kind: 'commando',
    km,
    detail: `${n} ateliers entre deux footings : ${what.replaceAll(' · ', ', ')}`,
    pace: 'easy',
    segments,
    fastKm: 0,
  }
}

/**
 * Le plan Commando à partir du plan de course généré sur mardi, jeudi et dimanche : la séance dure le mardi, les
 * ateliers le jeudi, la salle le lundi (haut) et le vendredi (bas). Allégées en semaine allégée et au début de
 * l'affûtage ; plus de salle les 10 derniers jours avant la course ni en semaine malade.
 */
export function commandoPlan(plan: Plan, raceDay: Day, offDays: Day[] = []): Plan {
  const n = plan.weeks.length
  const easySec = plan.paces.secPerKm.easy?.[1] ?? plan.paces.secPerKm.long?.[1] ?? 420
  const lastStrength = addDays(raceDay, -(RULES.noStrengthDays + 1))
  const off = new Set(offDays)
  const weeks = plan.weeks.map((w) => {
    const raceWeek = w.runs.some((r) => r.kind === 'race')
    const tue = addDays(w.start, 1)
    const thu = addDays(w.start, 3)
    const runs = w.runs.map((r) => ({ ...r }))
    // La séance dure va le mardi : le jeudi est pris par les ateliers.
    const onTue = runs.find((r) => r.day === tue)
    const onThu = runs.find((r) => r.day === thu)
    if (onTue && onThu && HARD_KINDS.has(onThu.kind) && !HARD_KINDS.has(onTue.kind)) [onTue.day, onThu.day] = [thu, tue]
    const thursday = runs.find((r) => r.day === thu)
    const frozen = plan.frozen !== null && w.index === plan.current
    const t = Math.min(1, w.index / Math.max(1, n - 4))
    // Reprise (lot 39) : 1re semaine sans ateliers ni jambes ; ensuite tout en léger.
    const reprise = w.reprise
    const lighter = w.deload || w.phase === 'taper' || reprise !== undefined
    const withAteliers = runs.map((r) =>
      r === thursday && !raceWeek && !frozen && !w.sick && reprise !== 0 && r.kind !== 'cross'
        ? commandoRun(thu, reprise !== undefined ? r.km : Math.max(RULES.minLongKm - 1, r.km), reprise !== undefined ? 0 : t, lighter, easySec, w.noStrength)
        : r,
    )
    const firstTaper = w.phase === 'taper' && plan.weeks[w.index - 1]?.phase !== 'taper'
    const strength: PlannedStrength[] =
      w.sick || w.noStrength || raceWeek || (w.phase === 'taper' && !firstTaper)
        ? []
        : (
            [
              // Semaine allégée : le test du lundi, jambes fraîches, à la place du haut du corps.
              w.deload && reprise === undefined
                ? ([UPPER_DAY, COMMANDO_TEST_ID, COMMANDO_NAMES.test] as const)
                : ([UPPER_DAY, COMMANDO_UPPER_ID, COMMANDO_NAMES.upper] as const),
              ...(w.phase === 'taper' || reprise === 0 ? [] : [[LOWER_DAY, COMMANDO_LOWER_ID, COMMANDO_NAMES.lower] as const]),
            ] as const
          )
            .map(([d, programId, name]) => ({ day: addDays(w.start, d), light: lighter && programId !== COMMANDO_TEST_ID, programId, name }))
            .filter((s) => s.day <= lastStrength && !off.has(s.day))
    return { ...w, runs: withAteliers.sort((a, b) => (a.day < b.day ? -1 : 1)), strength }
  })
  return { ...plan, weeks }
}
