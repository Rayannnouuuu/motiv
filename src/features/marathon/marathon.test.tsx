import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes, useLocation } from 'react-router-dom'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { profile } from '../../domain/marathon/fixtures'
import { generatePlan } from '../../domain/marathon/plan'
import type { MarathonProfile } from '../../domain/marathon/profile'
import { EMPTY_PROFILE } from '../../domain/model'
import { program } from '../../test/factories'
import { renderWithData, type RenderWithDataOptions } from '../../test/renderWithData'
import { TodayPage } from '../today/TodayPage'
import { WeekPage } from '../week/WeekPage'
import { beep } from '../log-sport/beep'
import { MarathonForm } from './MarathonForm'
import { CommandoBadge } from './CommandoAlert'
import { MarathonPage } from './MarathonPage'
import { fromForm, toForm } from './profileForm'
import { RunPage } from './RunPage'
import { loadRun, saveRun } from './runSession'

vi.mock('../log-sport/beep')

const TODAY = '2026-10-20' // mardi, 2e jour du plan
const base = profile({ startedOn: '2026-10-19' })

function Probe() {
  const loc = useLocation()
  return (
    <p>
      at {loc.pathname} {JSON.stringify(loc.state)}
    </p>
  )
}

const render = (
  ui: React.ReactElement,
  path: string,
  route: RenderWithDataOptions['route'],
  m: MarathonProfile | undefined,
  opts: RenderWithDataOptions = {},
) =>
  renderWithData(
    <Routes>
      <Route path={path} element={ui} />
      <Route path="*" element={<Probe />} />
    </Routes>,
    { today: TODAY, route, v1: m ? { profile: { ...EMPTY_PROFILE, marathon: m } } : undefined, ...opts },
  )

afterEach(() => {
  saveRun(null)
  vi.useRealTimers()
})

describe('questionnaire', () => {
  test('profil ↔ champs : taille reprise d’un « tour de taille » de 183, la course qui change fait repartir le plan', () => {
    const f = toForm(undefined, TODAY, 183)
    expect(f).toMatchObject({ height: '183', day: '2027-04-11', days: [1, 3, 5, 6], longRunDay: 6, chrono: 'none' })
    expect(fromForm({ ...f, days: [1, 3] }, TODAY, undefined)).toEqual({ ok: false, errors: ['Choisis au moins 3 jours de course par semaine.'] })
    expect(fromForm({ ...f, day: '2026-10-01' }, TODAY, undefined)).toMatchObject({ ok: false, errors: ['La date de course doit être à venir.'] })
    const kept = fromForm(toForm(base, TODAY, null), '2026-11-02', base)
    expect(kept.ok && kept.profile.startedOn).toBe('2026-10-19')
    const moved = fromForm({ ...toForm(base, TODAY, null), day: '2027-05-02' }, '2026-11-02', base)
    expect(moved.ok && moved.profile.startedOn).toBe('2026-11-02')
  })

  test('remplir et voir le plan : profil enregistré, poids tapé → pesée du jour', async () => {
    const { actions } = render(<MarathonForm />, '/moi/profil', '/moi/profil', undefined)
    await userEvent.type(screen.getByLabelText('Nom de la course'), 'Marathon de Paris')
    await userEvent.type(screen.getByLabelText('Poids'), '78')
    await userEvent.type(screen.getByLabelText('Km par semaine'), '35')
    await userEvent.type(screen.getByLabelText('Plus longue sortie du mois'), '16')
    await userEvent.click(screen.getByRole('button', { name: '10 km' }))
    await userEvent.type(screen.getByLabelText('Chrono, minutes'), '48')
    await userEvent.click(screen.getByRole('button', { name: 'Voir mon plan' }))
    expect(actions.saveBodyMetric).toHaveBeenCalledWith(expect.objectContaining({ day: TODAY, weightKg: 78 }))
    expect(actions.saveMarathon).toHaveBeenCalledWith(
      expect.objectContaining({
        race: { name: 'Marathon de Paris', day: '2027-04-11', kind: 'marathon', goalSec: null },
        level: { weeklyKm: 35, longestKm: 16, years: 0, chrono: { distance: '10k', sec: 2880, day: TODAY } },
        startedOn: TODAY,
      }),
    )
    expect(await screen.findByText(/^at \/plan\/course/)).toBeInTheDocument()
  })

  test('erreurs : affichées en haut, rien d’enregistré', async () => {
    const { actions } = render(<MarathonForm />, '/moi/profil', '/moi/profil', undefined)
    await userEvent.click(screen.getByRole('button', { name: 'Mardi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Jeudi' }))
    await userEvent.click(screen.getByRole('button', { name: 'Voir mon plan' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Choisis au moins 3 jours de course par semaine.')
    expect(actions.saveMarathon).not.toHaveBeenCalled()
  })
})

describe('plan', () => {
  test('sans profil : le questionnaire est proposé', async () => {
    render(<MarathonPage />, '/plan/course', '/plan/course', undefined)
    await userEvent.click(screen.getByRole('button', { name: 'Remplir le questionnaire' }))
    expect(screen.getByText(/^at \/moi\/profil/)).toBeInTheDocument()
  })

  test('faisable : compte à rebours, semaine en cours, séance du jour, allures, renfo', () => {
    render(<MarathonPage />, '/plan/course', '/plan/course', base, {
      data: { bodyMetrics: [{ id: 'w', day: '2026-10-01', weightKg: 75, waistCm: null, chestCm: null, armCm: null, thighCm: null }] },
    })
    expect(screen.getByText('J-173')).toBeInTheDocument()
    expect(screen.getByText(/^Semaine 1\/25 · Base et vitesse/)).toBeInTheDocument()
    const week = screen.getByRole('region', { name: 'Cette semaine' })
    expect(within(week).getByText("Aujourd'hui")).toBeInTheDocument()
    expect(within(week).getByRole('button', { name: 'Commencer : Footing facile' })).toBeInTheDocument()
    // Le renfo tombe un jour sans course (vendredi), pas avec le footing du jour.
    expect(within(week).queryByRole('button', { name: 'Commencer : Renfo coureur' })).not.toBeInTheDocument()
    expect(within(week).getAllByText(/Renfo coureur/).length).toBeGreaterThan(0)
    expect(within(screen.getByRole('region', { name: 'Tes allures' })).getByText('Allure marathon')).toBeInTheDocument()
    expect(screen.getByText(/la musculation sert la course/)).toBeInTheDocument()
  })

  test('délai trop court : refus argumenté, puis « viser un semi » régénère le plan', async () => {
    const short = profile({
      startedOn: '2026-10-19',
      race: { name: 'M', day: '2026-12-27', kind: 'marathon', goalSec: null },
      level: { weeklyKm: 15, longestKm: 8 },
    })
    const { actions } = render(<MarathonPage />, '/plan/course', '/plan/course', short)
    expect(screen.getByRole('heading', { name: 'Pas de plan pour cette date' })).toBeInTheDocument()
    expect(screen.getByText('Il manque 10 semaines : je ne génère pas de plan risqué pour tenir cette date.')).toBeInTheDocument()
    expect(screen.getByText('Course-marche : 16 semaines au minimum, il en manque 6.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /Viser un semi-marathon/ }))
    expect(actions.saveMarathon).toHaveBeenCalledWith({ ...short, race: { ...short.race, kind: 'half' }, startedOn: TODAY })
  })

  test('malade cette semaine', async () => {
    const { actions } = render(<MarathonPage />, '/plan/course', '/plan/course', base)
    await userEvent.click(screen.getByRole('switch', { name: 'Malade cette semaine' }))
    expect(actions.setSickWeek).toHaveBeenCalledWith('2026-10-19', true)
  })

  test('Aujourd’hui : la carte sport montre la sortie du plan, lancée d’un toucher', async () => {
    render(<TodayPage />, '/', '/', base)
    const sport = screen.getByRole('region', { name: /^Footing facile/ })
    expect(within(sport).getByText(/^Plan marathon · Base et vitesse · semaine 1 sur/)).toBeInTheDocument()
    await userEvent.click(within(sport).getAllByRole('button')[0])
    await userEvent.click(within(sport).getByRole('button', { name: 'Commencer' }))
    expect(screen.getByText(`at /course {"day":"${TODAY}","kind":"easy"}`)).toBeInTheDocument()
  })

  test('plan complet : ta muscu Push / Pull / Legs placée dans la semaine avec les sorties', async () => {
    const programs = ['Push', 'Pull', 'Legs'].map((name, i) => program({ id: name.toLowerCase(), name, position: i }))
    render(<WeekPage />, '/plan', '/plan', base, { data: { programs } })
    const days = within(screen.getByRole('region', { name: 'Jour par jour' })).getAllByRole('listitem')
    const text = days.map((d) => d.textContent).join(' | ')
    // Mardi, 2 jours sans course restent (mercredi, vendredi) : les 2 séances suivantes de la rotation, jamais avec une sortie.
    for (const name of ['Push', 'Pull']) expect(text).toContain(name)
    for (const d of days) if (/Push|Pull|Legs/.test(d.textContent ?? '')) expect(d.textContent).not.toMatch(/km/)
    expect(within(screen.getByRole('region', { name: /^Base et vitesse · semaine 1 sur/ })).getByText(/muscu 0 \/ /)).toBeInTheDocument()
  })

  test('programme Commando : une option dans Plan ; activé, la semaine type à la place de la muscu', async () => {
    const { actions } = render(<WeekPage />, '/plan', '/plan', base)
    const toggle = screen.getByRole('switch', { name: 'Programme Commando' })
    expect(toggle).not.toBeChecked()
    await userEvent.click(toggle)
    expect(actions.setCommando).toHaveBeenCalledWith(true)
  })

  test('programme Commando activé : salle, ateliers et sortie longue dans la semaine', () => {
    renderWithData(
      <Routes>
        <Route path="/plan" element={<WeekPage />} />
      </Routes>,
      { today: TODAY, route: '/plan', v1: { profile: { ...EMPTY_PROFILE, marathon: base, commando: { startedOn: '2026-10-19' } } } },
    )
    expect(screen.getByRole('switch', { name: 'Programme Commando' })).toBeChecked()
    const text = within(screen.getByRole('region', { name: 'Jour par jour' }))
      .getAllByRole('listitem')
      .map((d) => d.textContent)
      .join(' | ')
    expect(text).toContain('Ateliers commando')
    expect(text).toContain('Commando · Bas du corps')
    expect(screen.getByText(/^Commando · marathon/)).toBeInTheDocument()
    expect(screen.getByText(/^Pas encore de test\. Prochain test : /)).toBeInTheDocument()
  })

  test('débuffs Commando : séance d’hier ratée → bandeau rouge à rattraper ; au-delà de 48 h → gage et XP perdue', () => {
    const v1 = { profile: { ...EMPTY_PROFILE, marathon: base, commando: { startedOn: '2026-10-19' } } }
    const { unmount } = render(<TodayPage />, '/', '/', undefined, { v1 })
    const alert = screen.getByRole('alert', { name: 'Séances ratées' })
    expect(within(alert).getByText('Commando · Haut du corps')).toBeInTheDocument()
    expect(alert).toHaveTextContent(/rattrape-la d’ici .* au soir, sinon −20 XP Commando et un gage/)
    unmount()
    // Jeudi : lundi ratée pour de bon (gage), mardi encore rattrapable.
    renderWithData(<TodayPage />, { today: '2026-10-22', v1 })
    const later = screen.getByRole('alert', { name: 'Séances ratées' })
    expect(later).toHaveTextContent('2 séances ratées')
    expect(later).toHaveTextContent('Gage à ta prochaine séance : 25 burpees.')
    expect(later).toHaveTextContent('Grade : Recrue · 0 XP Commando')
  })

  test('pastille rouge sur l’icône : le nombre de séances ratées non réglées', () => {
    const setAppBadge = vi.fn(async () => {})
    Object.assign(navigator, { setAppBadge, clearAppBadge: vi.fn(async () => {}) })
    renderWithData(<CommandoBadge />, { today: '2026-10-22', v1: { profile: { ...EMPTY_PROFILE, marathon: base, commando: { startedOn: '2026-10-19' } } } })
    expect(setAppBadge).toHaveBeenCalledWith(2)
  })

  test('programme activé avant le test (lot 36) : sa séance de test est créée, une fois', () => {
    const { actions } = renderWithData(<CommandoBadge />, {
      today: '2026-10-22',
      v1: { profile: { ...EMPTY_PROFILE, marathon: base, commando: { startedOn: '2026-10-19' } } },
    })
    expect(actions.setCommando).toHaveBeenCalledTimes(1)
    expect(actions.setCommando).toHaveBeenCalledWith(true)
  })

  test('pause muscu (blessure) : un interrupteur dans Plan ; coupée, la date de fin est gardée', async () => {
    const { actions, unmount } = render(<WeekPage />, '/plan', '/plan', base)
    await userEvent.click(screen.getByRole('switch', { name: /^Pause muscu \(blessure\)/ }))
    expect(actions.saveMarathon).toHaveBeenCalledWith({ ...base, strengthPause: { from: TODAY } })
    unmount()
    const on = render(<WeekPage />, '/plan', '/plan', { ...base, strengthPause: { from: '2026-10-19' } })
    const toggle = screen.getByRole('switch', { name: /^Pause muscu \(blessure\)/ })
    expect(toggle).toBeChecked()
    await userEvent.click(toggle)
    expect(on.actions.saveMarathon).toHaveBeenCalledWith({ ...base, strengthPause: { from: '2026-10-19', to: TODAY } })
  })

  test('mode reprise : un interrupteur dans Plan ; activé, la semaine de reprise en cours', async () => {
    const { actions } = render(<WeekPage />, '/plan', '/plan', base)
    await userEvent.click(screen.getByRole('switch', { name: /^Mode reprise/ }))
    expect(actions.saveMarathon).toHaveBeenCalledWith({ ...base, reprise: '2026-10-19' })
  })

  test('mode reprise activé : semaine 1 sur 3 ; le couper l’enlève du profil', async () => {
    const { actions } = render(<WeekPage />, '/plan', '/plan', { ...base, reprise: '2026-10-19' })
    const toggle = screen.getByRole('switch', { name: /^Mode reprise/ })
    expect(toggle).toBeChecked()
    expect(screen.getByText('Semaine 1 sur 3')).toBeInTheDocument()
    await userEvent.click(toggle)
    expect(actions.saveMarathon).toHaveBeenCalledWith(base)
  })

  test('Plan sans course : « Préparer une course » ouvre le questionnaire', async () => {
    render(<WeekPage />, '/plan', '/plan', undefined)
    await userEvent.click(screen.getByRole('button', { name: /Préparer une course/ }))
    expect(screen.getByText(/^at \/moi\/profil/)).toBeInTheDocument()
  })

  test.each([
    ['Plan › Marathon (en haut)', () => render(<MarathonPage />, '/plan/course', '/plan/course', base)],
    ['onglet Plan', () => render(<WeekPage />, '/plan', '/plan', base)],
  ])('repartir de zéro aujourd’hui depuis %s : confirmation, puis semaine 1 à ton niveau', async (_, show) => {
    const { actions } = show()
    await userEvent.click(screen.getByRole('button', { name: 'Repartir de zéro aujourd’hui' }))
    expect(screen.getByText(/^Repartir de zéro aujourd’hui \? Le plan reprend à la semaine 1 cette semaine, avec 35 km par semaine/)).toBeInTheDocument()
    expect(actions.saveMarathon).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Repartir de zéro' }))
    expect(actions.saveMarathon).toHaveBeenCalledWith({ ...base, startedOn: TODAY })
  })

  test('Semaine : J-N, la phase, le prévu jour par jour ; la sortie du jour se lance d’un toucher', async () => {
    render(<WeekPage />, '/plan', '/plan', base)
    const hero = screen.getByRole('region', { name: /^Base et vitesse · semaine 1 sur/ })
    expect(within(hero).getByText('J-173')).toBeInTheDocument()
    expect(within(hero).getByRole('img', { name: 'Phase en cours : Base et vitesse' })).toBeInTheDocument()
    const today = screen.getByRole('listitem', { current: 'date' })
    await userEvent.click(within(today).getByRole('button', { name: /^Footing facile/ }))
    expect(screen.getByText(`at /course {"day":"${TODAY}","kind":"easy"}`)).toBeInTheDocument()
  })
})

describe('séance de course', () => {
  test('footing : allure cible, chrono, fin de sortie avec distance, durée et douleur', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    const { actions } = render(<RunPage />, '/course', { pathname: '/course', state: { day: TODAY, kind: 'easy' } }, base)
    expect(screen.getByRole('heading', { name: 'Footing facile' })).toBeInTheDocument()
    expect(screen.getByText(/\/km/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(loadRun()).toMatchObject({ day: TODAY, kind: 'easy' })
    act(() => vi.advanceTimersByTime(35 * 60_000))
    await user.click(screen.getByRole('button', { name: 'Terminer' }))
    const planned = generatePlan(base, null, [], TODAY).weeks[0].runs.find((r) => r.day === TODAY)!.km
    expect(screen.getByLabelText('Distance en km')).toHaveValue(String(planned).replace('.', ','))
    expect(screen.getByLabelText('Durée, minutes')).toHaveValue('35')
    await user.click(screen.getAllByRole('radio', { name: '4' })[0])
    await user.click(screen.getAllByRole('radio', { name: '4' })[1])
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }))
    expect(actions.saveRun).toHaveBeenCalledWith(expect.objectContaining({ day: TODAY, km: planned, durationMin: 35, pain: 0, flowRating: 4, desireRating: 4 }))
    expect(loadRun()).toBeNull()
    expect(await screen.findByText(/^at \/xp/)).toBeInTheDocument()
  })

  test('sortie longue ajoutée à la main : plus de « course libre », un guide, une allure et un bloc au minuteur', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    render(<RunPage />, '/course', { pathname: '/course', state: { day: TODAY, kind: 'long', km: 18 } }, base)
    expect(screen.getByRole('heading', { name: 'Sortie longue' })).toBeInTheDocument()
    expect(screen.queryByText('Course libre')).not.toBeInTheDocument()
    expect(screen.getByText(/18 km · Sortie longue, régulière et facile/)).toBeInTheDocument()
    expect(screen.getByText(/\/km/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(loadRun()).toMatchObject({ day: TODAY, kind: 'long', km: 18 })
    expect(screen.getByText('Régulier et facile')).toBeInTheDocument()
    expect(screen.getAllByText(/\/km/).length).toBeGreaterThanOrEqual(2)
  })

  test('sans plan marathon : la sortie ajoutée a quand même son nom et sa consigne', () => {
    render(<RunPage />, '/course', { pathname: '/course', state: { day: TODAY, kind: 'intervals', km: 8 } }, undefined)
    expect(screen.getByRole('heading', { name: 'Fractionné' })).toBeInTheDocument()
    expect(screen.getByText(/8 × 400 m vite/)).toBeInTheDocument()
  })

  test('course-marche : minuteur d’intervalles, un bip à chaque bloc', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime })
    // Débutant : 26 semaines au minimum, course le 16 mai.
    const beginner = profile({
      startedOn: '2026-10-19',
      race: { name: 'M', day: '2027-05-16', kind: 'marathon', goalSec: null },
      level: { weeklyKm: 0, longestKm: 0, years: 0, chrono: null },
      constraints: { days: [1, 3, 5], longRunDay: 5, gym: false },
    })
    render(<RunPage />, '/course', { pathname: '/course', state: { day: TODAY, kind: 'walkRun' } }, beginner)
    await user.click(screen.getByRole('button', { name: 'Démarrer' }))
    expect(screen.getByText('Marche d’échauffement')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5 * 60_000 + 1000))
    expect(screen.getByText('Course')).toBeInTheDocument()
    expect(screen.getByText('Ensuite : Marche (1:00)')).toBeInTheDocument()
    expect(beep).toHaveBeenCalledTimes(1)
  })
})
