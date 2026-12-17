import { fireEvent, screen, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { EMPTY_PROFILE } from '../../domain/model'
import { renderWithData } from '../../test/renderWithData'
import { MonthlyCard, MonthlyFailed } from './MonthlyCard'

vi.mock('../proofs/media', () => ({ shrinkPhoto: async () => ({ bytes: new ArrayBuffer(4), mime: 'image/jpeg' }) }))

test('défi imposé de décembre : 50 000 pas, validé par une photo rattachée au mois', async () => {
  const { actions } = renderWithData(<MonthlyCard />, { today: '2026-12-17' })
  const card = screen.getByRole('region', { name: 'Défi du mois' })
  expect(card).toHaveTextContent('Défi du mois · décembre · encore 15 jours')
  expect(card).toHaveTextContent('50 000 pas en une journée')
  expect(card).toHaveTextContent('Réussi : +100 XP. Raté à la fin du mois : −100 XP Commando.')
  fireEvent.change(within(card).getByLabelText('Photo de preuve du défi'), { target: { files: [new File(['x'], 'pas.jpg', { type: 'image/jpeg' })] } })
  await vi.waitFor(() => expect(actions.saveProof).toHaveBeenCalled())
  expect(vi.mocked(actions.saveProof).mock.calls[0][0]).toMatchObject({ kind: 'photo', day: '2026-12-17', challenge: '2026-12' })
})

test('défi mesuré : la progression du mois (janvier : 200 pompes en une séance)', () => {
  renderWithData(<MonthlyCard />, { today: '2027-01-10' })
  const card = screen.getByRole('region', { name: 'Défi du mois' })
  expect(card).toHaveTextContent('200 pompes en une séance')
  expect(within(card).getByRole('progressbar', { name: 'Défi du mois : 0 / 200 pompes (meilleure séance)' })).toBeInTheDocument()
})

test('réussi : le jour et l’XP', () => {
  const proofs = [
    {
      id: 'p',
      discipline: 'sport' as const,
      kind: 'photo' as const,
      day: '2026-12-20',
      createdAt: '2026-12-20T20:00:00Z',
      mime: 'image/jpeg',
      challenge: '2026-12',
    },
  ]
  renderWithData(<MonthlyCard />, { today: '2026-12-22', v1: { profile: { ...EMPTY_PROFILE, proofs } } })
  expect(screen.getByRole('region', { name: 'Défi du mois' })).toHaveTextContent('Réussi le 20 déc. · +100 XP')
})

test('défi du mois dernier raté : bandeau rouge tout le mois', () => {
  renderWithData(<MonthlyFailed />, { today: '2027-01-20' })
  const alert = screen.getByRole('alert', { name: 'Défi raté' })
  expect(alert).toHaveTextContent('Défi de décembre raté : 50 000 pas en une journée')
  expect(alert).toHaveTextContent('−100 XP Commando')
})
