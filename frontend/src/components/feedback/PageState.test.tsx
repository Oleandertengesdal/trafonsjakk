import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { en } from '../../i18n/en'
import { I18nProvider } from '../../i18n/I18nProvider'
import { BackLink } from './BackLink'
import { QueryState, queryFallback } from './PageState'

function wrap(ui: React.ReactNode) {
  localStorage.setItem('tf-lang', 'en')
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <I18nProvider>
        <MemoryRouter>{ui}</MemoryRouter>
      </I18nProvider>
    </QueryClientProvider>,
  )
}

function List({ load }: { load: () => Promise<string[]> }) {
  const q = useQuery({ queryKey: ['list'], queryFn: load })
  return (
    <QueryState query={q} skeleton={<p>skeleton</p>} isEmpty={(xs) => xs.length === 0} empty={<p>nothing yet</p>}>
      {(xs) => (
        <ul>
          {xs.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
    </QueryState>
  )
}

function Detail({ load }: { load: () => Promise<string> }) {
  const q = useQuery({ queryKey: ['detail'], queryFn: load })
  const state = queryFallback(q, { skeleton: <p>loading page</p>, notFound: <p>no such thing</p> })
  if (state) return state
  return <h1>{q.data}</h1>
}

const problem = (status: number, code: string) => new ApiError(status, code, { code })

describe('QueryState', () => {

  it('shows the skeleton, then the data', async () => {
    let resolve: (xs: string[]) => void = () => {}
    wrap(<List load={() => new Promise((r) => (resolve = r))} />)
    expect(screen.getByText('skeleton')).toBeInTheDocument()
    resolve(['Kari', 'Ola'])
    expect(await screen.findByText('Kari')).toBeInTheDocument()
    expect(screen.queryByText('skeleton')).not.toBeInTheDocument()
  })

  it('shows the empty state when there is nothing', async () => {
    wrap(<List load={() => Promise.resolve([])} />)
    expect(await screen.findByText('nothing yet')).toBeInTheDocument()
  })

  it('says what went wrong instead of looking empty, and tries again', async () => {
    const load = vi.fn().mockRejectedValueOnce(problem(503, 'server.unavailable')).mockResolvedValueOnce(['Per'])
    wrap(<List load={load} />)
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByText('nothing yet')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: en.common.tryAgain }))
    expect(await screen.findByText('Per')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(2)
  })
})

describe('queryFallback', () => {
  it('returns the not-found page for a 404 and an error with retry otherwise', async () => {
    const { unmount } = wrap(<Detail load={() => Promise.reject(problem(404, 'game.not_found'))} />)
    expect(await screen.findByText('no such thing')).toBeInTheDocument()
    unmount()
    wrap(<Detail load={() => Promise.reject(problem(500, 'server_error'))} />)
    expect(await screen.findByRole('button', { name: en.common.tryAgain })).toBeInTheDocument()
  })

  it('gets out of the way once there is data', async () => {
    wrap(<Detail load={() => Promise.resolve('Vinterserien')} />)
    expect(await screen.findByRole('heading', { name: 'Vinterserien' })).toBeInTheDocument()
  })
})

describe('BackLink', () => {
  it('names where it goes, including the visible text (WCAG 2.5.3)', () => {
    wrap(<BackLink to="/tournaments">{en.nav.tournaments}</BackLink>)
    const link = screen.getByRole('link', { name: en.common.backTo(en.nav.tournaments) })
    expect(link).toHaveAttribute('href', '/tournaments')
    expect(link).toHaveTextContent(en.nav.tournaments)
  })
})
