import { inSpace, useSpace } from '../../app/space'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useActions, useAppData } from '../../data/AppDataContext'
import { Icon } from '../../design/icons'
import { TONE } from '../../design/tone'
import { addDays, daysBetween, isoWeek, shortDate, weekStart } from '../../domain/date'
import { PHASE_LABELS, RULES, type Phase, type Plan } from '../../domain/marathon/plan'
import { strengthPausedOn } from '../../domain/marathon/profile'
import { runOf } from '../../domain/marathon/runs'
import { getSkill } from '../../content/guitar'
import { weekFocus } from '../../domain/guitar/session'
import { focusOf, reviewDue } from '../../domain/weeklyReview'
import { Gauge } from '../../ui/Gauge'
import { Hero } from '../../ui/Hero'
import { Group, SectionHeader } from '../../ui/List'
import { Pill } from '../../ui/Pill'
import { Screen } from '../../ui/Screen'
import { Switch, SwitchRow } from '../../ui/Switch'
import { TileRow } from '../../ui/Tile'
import { dayLabel, km } from '../marathon/format'
import { RestartPlan } from '../marathon/RestartPlan'
import type { TestResult } from '../../domain/marathon/debuffs'
import { useCommandoStatus } from '../marathon/useCommandoStatus'
import { useMarathon } from '../marathon/useMarathon'
import { useStartPlanned } from '../marathon/useStartPlanned'
import { DaySheet, type Chip } from './DaySheet'
import { itemLabel } from './itemLabel'
import { itemsOn, addSession, moveItem, removeItem, EMPTY_EDITS, type DayItem, type PlannedItem } from '../../domain/dayItems'
import { currentWeek, planWeekLabel, planWeekProgress } from './planWeek'
import { useRhythm } from './useRhythm'

const PHASES: Phase[] = ['base', 'development', 'specific', 'taper']
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

/** Les 4 phases du plan, à la largeur de leur nombre de semaines ; la phase en cours et celles d'avant en couleur. */
function PhaseBar({ plan }: { plan: Plan }) {
  const current = plan.weeks[plan.current]?.phase
  const counts = PHASES.map((p) => [p, plan.weeks.filter((w) => w.phase === p).length] as const).filter(([, n]) => n > 0)
  const reached = (p: Phase) => PHASES.indexOf(p) <= PHASES.indexOf(current ?? 'base')
  return (
    <div aria-label={`Phase en cours : ${current ? PHASE_LABELS[current] : 'pas commencée'}`} role="img">
      <div className="flex gap-1">
        {counts.map(([p, n]) => (
          <div key={p} style={{ flex: n }} className={`h-2 rounded-full ${reached(p) ? 'bg-sport' : 'bg-fill-strong'}`} />
        ))}
      </div>
      <div className="mt-1.5 flex gap-1 text-[0.6875rem] font-semibold">
        {counts.map(([p, n]) => (
          <span key={p} style={{ flex: n }} className={`min-w-0 truncate ${p === current ? 'text-ink' : 'text-muted'}`}>
            {PHASE_LABELS[p]}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Le dernier test Commando et ses progrès, et la date du prochain (lot 36). */
function CommandoTests({ tests, next }: { tests: TestResult[]; next: string | null }) {
  const last = tests.at(-1)
  const prev = tests.at(-2)
  const delta = (k: keyof Omit<TestResult, 'day'>) => {
    const d = last && prev ? last[k] - prev[k] : 0
    return d > 0 ? ` (+${d})` : d < 0 ? ` (${d})` : ''
  }
  return (
    <p className="t-footnote text-muted">
      {last
        ? `Dernier test (${shortDate(last.day)}) : ${last.pushUps} pompes${delta('pushUps')}, ${last.pullUps} tractions${delta('pullUps')}, ${last.plankSec} s de gainage${delta('plankSec')}.`
        : 'Pas encore de test.'}
      {next && ` Prochain test : ${shortDate(next)}.`}
    </p>
  )
}

function ChipView({ c }: { c: Chip }) {
  const look = `tap inline-flex h-7 items-center gap-1.5 rounded-full pr-2.5 pl-2 t-footnote font-medium whitespace-nowrap ${
    c.done ? 'border border-line text-muted' : `${TONE.tint[c.tone]} text-ink`
  }`
  const body: ReactNode = (
    <>
      <Icon name={c.done ? 'check' : c.icon} className={TONE.text[c.tone]} />
      {c.text}
    </>
  )
  if (c.to)
    return (
      <Link to={c.to} className={look}>
        {body}
      </Link>
    )
  if (c.onClick)
    return (
      <button type="button" onClick={c.onClick} className={look}>
        {body}
      </button>
    )
  return <span className={look.replace('tap ', '')}>{body}</span>
}

/**
 * Semaine : le plan, ce qui est prévu jour par jour, plan marathon compris (REFONTE §7). Ce qui est fait se
 * corrige d'un toucher ; ce qui est prévu aujourd'hui se lance.
 */
export function WeekPage() {
  const { data, v1, today } = useAppData()
  const mk = useMarathon()
  const commando = useCommandoStatus()
  const start = useStartPlanned()
  const { setOffDay, savePlanEdits, setCommando, saveMarathon } = useActions()
  const navigate = useNavigate()
  const [openDay, setOpenDay] = useState<string | null>(null)
  const monday = weekStart(today)
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i))
  // Semaine affichée dans « Jour par jour » : celle-ci, ou une des suivantes (jusqu'à la course) pour y poser ses indisponibilités.
  const [shift, setShift] = useState(0)
  const [editing, setEditing] = useState(false)
  const lastShift = mk ? Math.max(0, daysBetween(monday, weekStart(mk.m.race.day)) / 7) : 0
  const shownMonday = addDays(monday, 7 * shift)
  const shownDays = Array.from({ length: 7 }, (_, i) => addDays(shownMonday, i))
  const off = new Set(mk?.m.offDays ?? [])
  const { week: goals, streak } = useRhythm()
  const plan = mk?.plan ?? null
  // Pause muscu en cours (blessure, lot 39).
  const paused = mk ? strengthPausedOn(mk.m, today) : false
  // Mode reprise en cours (lot 39) : la semaine (0, 1 ou 2) d'après le plan.
  const reprise = plan?.weeks[plan.current]?.reprise
  const planWeek = currentWeek(plan)
  const race = mk?.m.race.kind ?? 'marathon'
  const sportGoal = goals.sport
  const names = new Map(data.programs.map((p) => [p.id, p.name]))
  const edits = v1.profile.planEdits ?? EMPTY_EDITS
  const label = (i: PlannedItem) => itemLabel(i, (id) => names.get(id))
  /** Lancer une séance d'aujourd'hui. Une sortie ajoutée n'a pas de détail au plan : on passe sa distance. */
  const launch = ({ item: i, addedId }: DayItem) =>
    i.kind === 'strength'
      ? start.strength(i.programId, i.light)
      : i.kind === 'guitar'
        ? navigate('/seance')
        : i.runKind !== 'cross' && navigate('/course', { state: { day: today, kind: i.runKind, ...(addedId ? { km: i.km } : {}) } })
  const programs = data.programs.filter((p) => !p.archived).sort((a, b) => a.position - b.position)

  const focusId = v1.profile.guitar ? weekFocus(v1.profile.guitar.progress, v1.profile.guitar.focus, today) : null
  const guitarFocus = focusId ? getSkill(focusId) : null
  // Dans l'espace Sport, le plan ne montre que le sport (sorties, muscu).
  const { space } = useSpace()
  const shown = (['guitar', 'sport'] as const).filter((d) => inSpace(space, d))
  const sum = (k: 'done' | 'goal') => shown.reduce((n, d) => n + (d === 'sport' ? sportGoal : goals.guitar)[k], 0)
  const weekName = shift === 0 ? 'Cette semaine' : shift === 1 ? 'Semaine prochaine' : `Semaine du ${shortDate(shownMonday)}`

  const chipsOf = (day: string): Chip[] => {
    const chips: Chip[] = []
    const sessions = v1.sessions.filter((s) => s.day === day && inSpace(space, s.discipline)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    for (const s of sessions) {
      const run = runOf(s)
      const text = s.discipline === 'guitar' ? `Guitare ${s.durationMin} min` : run ? `Course ${km(run.km)}` : (names.get(s.templateId ?? '') ?? 'Muscu')
      chips.push({
        key: s.id,
        tone: s.discipline,
        icon: s.discipline === 'sport' && !run ? 'muscu' : s.discipline,
        text,
        done: true,
        to: `/log/corriger/${s.id}`,
      })
    }
    // Le prévu (plan et séances ajoutées), tant qu'il n'est pas fait ; un jour passé de la semaine : manqué.
    for (const it of itemsOn(day, { plan, edits, sessions: v1.sessions })) {
      if (it.done || !inSpace(space, it.item.kind === 'guitar' ? 'guitar' : 'sport')) continue
      const missed = day < today
      const text = label(it.item)
      chips.push({
        key: it.key,
        tone: it.item.kind === 'guitar' ? 'guitar' : 'sport',
        icon: it.item.kind === 'strength' ? 'muscu' : it.item.kind === 'guitar' ? 'guitar' : 'sport',
        text: missed ? `${text} · manquée` : text,
        done: false,
        item: it,
        onClick: day === today ? () => launch(it) : undefined,
      })
    }
    return chips
  }

  return (
    <Screen
      title="Plan"
      overline={`Semaine ${isoWeek(today)} · ${monday.slice(5, 7) === days[6].slice(5, 7) ? Number(monday.slice(8)) : shortDate(monday)} – ${shortDate(days[6])}`}
      pill={
        <Pill>
          {sum('done')} / {sum('goal')} séances
        </Pill>
      }
    >
      <div className="flex flex-col gap-6">
        {mk && plan && planWeek ? (
          <Hero
            tone="sport"
            overline={mk.commando ? `Commando · ${race === 'marathon' ? 'marathon' : 'semi'}` : `Sport · ${race === 'marathon' ? 'marathon' : 'semi'} + muscu`}
            aside={mk.daysLeft >= 0 ? `J-${mk.daysLeft}` : undefined}
            titleId="plan-title"
            title={planWeekLabel(plan)}
            subtitle="Un seul plan : tes sorties et ta muscu placées ensemble."
          >
            <PhaseBar plan={plan} />
            {commando && (
              <p className="t-subhead">
                <span className="font-semibold">Grade : {commando.grade.name}</span>
                {commando.demoted && ' (en baisse)'} · {commando.xp} XP Commando
                {commando.next && (
                  <span className="text-muted">
                    {' '}
                    · {commando.next.name} à {commando.next.min} XP
                  </span>
                )}
              </p>
            )}
            {commando && <CommandoTests tests={commando.tests} next={commando.nextTest} />}
            {plan.frozen && <p className="t-subhead rounded-lg bg-record/15 px-3 py-2">{plan.frozen}</p>}
            <div className="border-t border-line pt-3">
              <p className="t-footnote flex items-baseline justify-between gap-2">
                <span className="text-muted">Sport cette semaine</span>
                <span className="font-semibold tabular-nums">{planWeekProgress(planWeek, v1.sessions).text}</span>
              </p>
              <Gauge
                value={Math.round(planWeekProgress(planWeek, v1.sessions).ratio * 100)}
                max={100}
                color="sport"
                label="Kilomètres de la semaine"
                className="mt-2 h-1.5"
              />
            </div>
            <div className="flex flex-col gap-1">
              <Link to="/plan/course" className="hit tap t-subhead self-start font-semibold text-sport">
                Voir le plan
              </Link>
              <RestartPlan mk={mk} />
            </div>
          </Hero>
        ) : (
          <Hero
            tone="accent"
            overline="Objectifs de la semaine"
            titleId="plan-title"
            title={`${sum('done')} séances sur ${sum('goal')}`}
            subtitle={
              streak.weeks > 0
                ? `${streak.weeks} semaine${streak.weeks > 1 ? 's' : ''} réussie${streak.weeks > 1 ? 's' : ''} d'affilée`
                : 'Semaine réussie : les deux objectifs tenus. Repos et jours légers ne cassent rien.'
            }
          >
            {shown.map((d) => (
              <div key={d}>
                <p className="t-footnote flex items-baseline justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-muted">
                    <Icon name={d} className={TONE.text[d]} />
                    {d === 'guitar' ? 'Guitare · séances de 30 min' : 'Sport · séances'}
                  </span>
                  <span className="font-semibold tabular-nums">
                    {goals[d].done} / {goals[d].goal}
                  </span>
                </p>
                <Gauge
                  value={goals[d].done}
                  max={goals[d].goal}
                  color={d}
                  label={d === 'guitar' ? 'Séances de guitare' : 'Séances de sport'}
                  className="mt-2 h-1.5"
                />
              </div>
            ))}
            {mk && !plan && (
              <Link to="/plan/course" className="hit tap t-subhead self-start font-semibold text-sport">
                Plan marathon : voir les options
              </Link>
            )}
          </Hero>
        )}

        {mk && (
          <Group footer="5 jours : salle haut du corps (lundi), séance dure de course (mardi), ateliers au poids du corps (jeudi), salle bas du corps (vendredi), sortie longue (dimanche). Remplace ta muscu Push / Pull / Legs ; la course reste celle de ta course.">
            <SwitchRow title="Programme Commando" checked={mk.commando} onChange={(on) => void setCommando(on)} />
          </Group>
        )}

        {mk && (
          <Group footer="Blessé (poignet, épaule…) : plus aucune séance de muscu, ateliers Commando sans les mains (fentes, squats sautés, chaise contre un mur), et un défi du mois de muscu ne coûte rien. Coupe-la une fois guéri.">
            <SwitchRow
              title="Pause muscu (blessure)"
              subtitle={paused ? `Depuis le ${shortDate(mk.m.strengthPause!.from)}` : undefined}
              checked={paused}
              onChange={(on) => void saveMarathon({ ...mk.m, strengthPause: on ? { from: today } : { from: mk.m.strengthPause?.from ?? today, to: today } })}
            />
          </Group>
        )}

        {mk && (
          <Group footer="Jambes en compote, reprise après une pause ? 3 semaines douces : 10 puis 12,5 puis 15 km, sorties de 3 km au moins, pas de séance dure les 2 premières semaines, salle légère (sans jambes la 1re semaine). Ensuite le plan reprend sa progression.">
            <SwitchRow
              title="Mode reprise"
              subtitle={reprise !== undefined ? `Semaine ${reprise + 1} sur ${RULES.repriseKm.length}` : '3 semaines'}
              checked={reprise !== undefined}
              onChange={(on) => {
                const { reprise: _, ...rest } = mk.m
                void saveMarathon(on ? { ...rest, reprise: monday } : rest)
              }}
            />
          </Group>
        )}

        {!mk && (
          <TileRow
            tone="sport"
            title="Préparer une course"
            subtitle="Marathon ou semi : un plan à rebours depuis la date"
            onClick={() => navigate('/moi/profil')}
          />
        )}

        {inSpace(space, 'guitar') && guitarFocus && (
          <Link to="/seance" className="tap-row flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
            <p className="t-subhead min-w-0 flex-1">
              <span className="t-overline mr-2 text-guitar">Focus guitare</span>
              {guitarFocus.name}
            </p>
            <Icon name="chevron" className="text-faint" />
          </Link>
        )}

        {(focusOf(v1.profile.reviews, today) || reviewDue(v1.profile.reviews, today)) && (
          <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 shadow-card">
            <p className="t-subhead min-w-0 flex-1">
              <span className="t-overline mr-2 text-muted">Focus</span>
              {focusOf(v1.profile.reviews, today) ?? 'Pas encore choisi'}
            </p>
            <Link to="/bilan" className="hit tap t-footnote shrink-0 font-semibold text-accent">
              {reviewDue(v1.profile.reviews, today) ? 'Faire le bilan' : 'Modifier'}
            </Link>
          </div>
        )}

        <section aria-labelledby="days-title">
          <SectionHeader
            id="days-title"
            title="Jour par jour"
            action={
              mk ? (
                <button type="button" aria-pressed={editing} className="hit tap" onClick={() => setEditing(!editing)}>
                  {editing ? 'OK' : 'Mes dispos'}
                </button>
              ) : undefined
            }
          />
          {mk && (
            <div className="mb-2 flex items-center justify-between gap-2">
              <button
                type="button"
                aria-label="Semaine d'avant"
                disabled={shift === 0}
                onClick={() => setShift(shift - 1)}
                className="tap flex size-11 items-center justify-center rounded-full disabled:opacity-30"
              >
                <Icon name="chevron" className="rotate-180" />
              </button>
              <p className="t-subhead font-semibold" aria-live="polite">
                {weekName}
              </p>
              <button
                type="button"
                aria-label="Semaine d'après"
                disabled={shift >= lastShift}
                onClick={() => setShift(shift + 1)}
                className="tap flex size-11 items-center justify-center rounded-full disabled:opacity-30"
              >
                <Icon name="chevron" />
              </button>
            </div>
          )}
          {editing && (
            <p className="t-footnote pb-2 text-muted">
              Décoche les jours où tu n'es pas disponible : le plan replace tes sorties et ta muscu sur les autres jours.
            </p>
          )}
          <ol className="rows overflow-hidden rounded-xl border border-line bg-surface shadow-card">
            {shownDays.map((day, i) => {
              const isOff = off.has(day)
              const chips = isOff ? [] : chipsOf(day)
              const isToday = day === today
              return (
                <li
                  key={day}
                  aria-current={isToday ? 'date' : undefined}
                  className={`relative flex min-h-11.5 items-center gap-3 px-3 py-1.5 ${isToday ? 'bg-surface-2' : ''}`}
                >
                  {!editing && (
                    <button type="button" aria-label={`Ouvrir ${dayLabel(day)}`} onClick={() => setOpenDay(day)} className="tap-row absolute inset-0" />
                  )}
                  <span className={`flex w-10 shrink-0 flex-col items-center ${isToday ? 'text-ink' : 'text-muted'}`}>
                    <span className="text-[0.6875rem] font-semibold tracking-[0.06em] uppercase">{WEEKDAYS[i]}</span>
                    <span className="t-title3 font-display font-bold">{Number(day.slice(8))}</span>
                  </span>
                  <span className="relative flex min-w-0 flex-1 flex-wrap gap-1.5">
                    {isOff ? (
                      <span className="t-footnote inline-flex items-center gap-1 text-muted">
                        <Icon name="close" />
                        Indisponible
                      </span>
                    ) : chips.length > 0 ? (
                      chips.map((c) => <ChipView key={c.key} c={c} />)
                    ) : (
                      <span className="t-footnote text-muted">{day < today ? 'Repos' : isToday ? "Rien d'enregistré" : '—'}</span>
                    )}
                  </span>
                  {editing && day >= today && <Switch label={`Disponible le ${dayLabel(day)}`} checked={!isOff} onChange={(v) => void setOffDay(day, !v)} />}
                </li>
              )
            })}
          </ol>
        </section>
      </div>
      {openDay && (
        <DaySheet
          label={dayLabel(openDay)}
          items={off.has(openDay) ? [] : chipsOf(openDay)}
          log={openDay === today ? { day: openDay, when: "Aujourd'hui" } : openDay === addDays(today, -1) ? { day: openDay, when: 'Hier' } : null}
          isToday={openDay === today}
          edits={{
            day: openDay,
            today,
            programs,
            onAdd: (day, item) => void savePlanEdits(addSession(edits, day, item, crypto.randomUUID())),
            onMove: (it, to) => void savePlanEdits(moveItem(edits, it, to, crypto.randomUUID())),
            onRemove: (it) => void savePlanEdits(removeItem(edits, it)),
          }}
          off={mk && openDay >= today ? off.has(openDay) : null}
          onOff={(v) => void setOffDay(openDay, v)}
          onNavigate={(to, state) => navigate(to, state ? { state } : undefined)}
          onClose={() => setOpenDay(null)}
        />
      )}
    </Screen>
  )
}
