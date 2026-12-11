import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './api/queryClient'
import { AuthProvider } from './auth/AuthProvider'
import { RequireAdmin, RequireAuth } from './auth/RequireAuth'
import { AppShell } from './components/layout/AppShell'
import { RouteProgress } from './components/layout/RouteProgress'
import { RouteTransition } from './components/layout/RouteTransition'
import { Skeleton } from './components/ui/Skeleton'
import { ToastProvider } from './components/ui/Toast'
import { I18nProvider } from './i18n/I18nProvider'
import { FeedbackPage } from './pages/FeedbackPage'
import { GamesPage } from './pages/GamesPage'
import { HomePage } from './pages/HomePage'
import { LeaderboardPage } from './pages/LeaderboardPage'
import { LogGamePage } from './pages/LogGamePage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { RegisterPage } from './pages/RegisterPage'
import { ResetPasswordPage } from './pages/ResetPasswordPage'
import { TournamentsPage } from './pages/TournamentsPage'
import { CrashPage } from './components/errors/CrashPage'
import { ErrorBoundary } from './components/errors/ErrorBoundary'

const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })))
const TournamentDetailPage = lazy(() => import('./pages/TournamentDetailPage').then((m) => ({ default: m.TournamentDetailPage })))
const TournamentNewPage = lazy(() => import('./pages/TournamentNewPage').then((m) => ({ default: m.TournamentNewPage })))
const InvitesPage = lazy(() => import('./pages/InvitesPage').then((m) => ({ default: m.InvitesPage })))
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })))
const YearPage = lazy(() => import('./pages/YearPage').then((m) => ({ default: m.YearPage })))
const LivePage = lazy(() => import('./pages/LivePage').then((m) => ({ default: m.LivePage })))
const LiveGamePage = lazy(() => import('./pages/LiveGamePage').then((m) => ({ default: m.LiveGamePage })))
const PlayPage = lazy(() => import('./pages/PlayPage').then((m) => ({ default: m.PlayPage })))
const WatchPage = lazy(() => import('./pages/WatchPage').then((m) => ({ default: m.WatchPage })))
const OnlineGamePage = lazy(() => import('./pages/OnlineGamePage').then((m) => ({ default: m.OnlineGamePage })))
const TvPage = lazy(() => import('./pages/TvPage').then((m) => ({ default: m.TvPage })))
const RivalryPage = lazy(() => import('./pages/RivalryPage').then((m) => ({ default: m.RivalryPage })))
const OpeningsPage = lazy(() => import('./pages/OpeningsPage').then((m) => ({ default: m.OpeningsPage })))
const PuzzlesPage = lazy(() => import('./pages/PuzzlesPage').then((m) => ({ default: m.PuzzlesPage })))
const ImprovePage = lazy(() => import('./pages/ImprovePage').then((m) => ({ default: m.ImprovePage })))
const GameDetailPage = lazy(() => import('./pages/GameDetailPage').then((m) => ({ default: m.GameDetailPage })))

// Every page cross-fades in and out (RouteTransition); a lazily loaded one shows a placeholder and the
// progress bar while its code arrives
const screen = (node: ReactNode) => <RouteTransition>{node}</RouteTransition>
const page = (node: ReactNode) =>
  screen(
    <Suspense
      fallback={
        <>
          <RouteProgress />
          <Skeleton className="h-96 w-full rounded-panel" />
        </>
      }
    >
      {node}
    </Suspense>,
  )

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <I18nProvider>
        <ToastProvider>
          <AuthProvider>
            {/* Last resort: if anything outside a page crashes, the whole screen shows the crash page */}
            <ErrorBoundary
              fallback={(crash) => (
                <div className="min-h-dvh bg-page px-4">
                  <CrashPage {...crash} />
                </div>
              )}
            >
              <BrowserRouter>
                <Routes>
                  <Route path="/login" element={screen(<LoginPage />)} />
                  <Route path="/register" element={screen(<RegisterPage />)} />
                  {/* Public on purpose: people who can't log in can report that too */}
                  <Route path="/feedback" element={screen(<FeedbackPage />)} />
                  <Route path="/reset-password" element={screen(<ResetPasswordPage />)} />
                  {/* Full screen, without the app's navigation */}
                  <Route path="/tv" element={<RequireAuth>{page(<TvPage />)}</RequireAuth>} />
                  <Route
                    element={
                      <RequireAuth>
                        <AppShell />
                      </RequireAuth>
                    }
                  >
                    <Route index element={screen(<HomePage />)} />
                    <Route path="log" element={screen(<LogGamePage />)} />
                    <Route path="games" element={screen(<GamesPage />)} />
                    <Route path="games/:id" element={page(<GameDetailPage />)} />
                    <Route path="live" element={page(<LivePage />)} />
                    <Route path="live/:id" element={page(<LiveGamePage />)} />
                    <Route path="play" element={page(<PlayPage />)} />
                    <Route path="play/:id" element={page(<OnlineGamePage />)} />
                    <Route path="watch" element={page(<WatchPage />)} />
                    <Route path="leaderboard" element={screen(<LeaderboardPage />)} />
                    <Route path="openings" element={page(<OpeningsPage />)} />
                    <Route path="puzzles/*" element={page(<PuzzlesPage />)} />
                    <Route path="improve" element={page(<ImprovePage />)} />
                    <Route path="rivalry/:a/:b" element={page(<RivalryPage />)} />
                    <Route path="players/:username" element={page(<ProfilePage />)} />
                    <Route path="year/:year" element={page(<YearPage />)} />
                    <Route path="year/:year/:username" element={page(<YearPage />)} />
                    <Route path="tournaments" element={screen(<TournamentsPage />)} />
                    <Route path="tournaments/new" element={page(<TournamentNewPage />)} />
                    <Route path="tournaments/:id" element={page(<TournamentDetailPage />)} />
                    <Route path="invites" element={page(<InvitesPage />)} />
                    <Route path="settings" element={page(<SettingsPage />)} />
                    <Route path="admin" element={<RequireAdmin>{page(<AdminPage />)}</RequireAdmin>} />
                    <Route path="*" element={screen(<NotFoundPage />)} />
                  </Route>
                </Routes>
              </BrowserRouter>
            </ErrorBoundary>
          </AuthProvider>
        </ToastProvider>
      </I18nProvider>
    </QueryClientProvider>
  )
}
