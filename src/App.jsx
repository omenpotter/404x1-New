import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import NavigationTracker from '@/lib/NavigationTracker'
import { pagesConfig } from './pages.config'
import { lazy, Suspense } from 'react';
import { BrowserRouter, MemoryRouter, Route, Routes } from 'react-router-dom';

// The private demo build runs inside a sandboxed frame at an arbitrary address, so it routes in memory, starting at the Arena.
const DemoRouter = ({ children }) => <MemoryRouter initialEntries={['/Arena']}>{children}</MemoryRouter>;
const Router = import.meta.env.VITE_PREVIEW_DEMO === 'true' ? DemoRouter : BrowserRouter;
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
// The toast UI (and the class-merging library behind it, ~90 KB) loads after first paint; toasts raised earlier wait in the global store.
const Toaster = lazy(() => import("@/components/ui/toaster").then((m) => ({ default: m.Toaster })))
const About = lazy(() => import('@/pages/About'));
const Contact = lazy(() => import('@/pages/Contact'));
const Markets = lazy(() => import('@/pages/Markets'));
const Launch = lazy(() => import('@/pages/Launch'));
const AdminMultichain = lazy(() => import('@/pages/AdminMultichain'));
const Inventory = lazy(() => import('@/pages/Inventory'));
const AdminCosmetics = lazy(() => import('@/pages/AdminCosmetics'));
const AdminRewards = lazy(() => import('@/pages/AdminRewards'));
const AdminCollusion = lazy(() => import('@/pages/AdminCollusion'));
const Arena = lazy(() => import('@/pages/Arena'));
const SnakeGame = lazy(() => import('@/pages/arena/SnakeGame'));
const MergeGame = lazy(() => import('@/pages/arena/MergeGame'));
const DuelGame = lazy(() => import('@/pages/arena/DuelGame'));
const NoCrossGame = lazy(() => import('@/pages/arena/NoCrossGame'));
const Soundtrack = lazy(() => import('@/pages/arena/Soundtrack'));
const Rewards = lazy(() => import('@/pages/arena/Rewards'));

const { Pages, Layout, mainPage } = pagesConfig;
const mainPageKey = mainPage ?? Object.keys(Pages)[0];
const MainPage = mainPageKey ? Pages[mainPageKey] : <></>;

const LayoutWrapper = ({ children, currentPageName }) => Layout ?
  <Layout currentPageName={currentPageName}>{children}</Layout>
  : <>{children}</>;

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="ds-spinner" role="status" aria-label="Loading"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <Suspense fallback={<div className="fixed inset-0 flex items-center justify-center"><div className="ds-spinner" role="status" aria-label="Loading"></div></div>}>
    <Routes>
      <Route path="/" element={
        <LayoutWrapper currentPageName={mainPageKey}>
          <MainPage />
        </LayoutWrapper>
      } />
      {Object.entries(Pages).map(([path, Page]) => (
        <Route
          key={path}
          path={`/${path}`}
          element={
            <LayoutWrapper currentPageName={path}>
              <Page />
            </LayoutWrapper>
          }
        />
      ))}
      <Route path="/About" element={
        <LayoutWrapper currentPageName="About">
          <About />
        </LayoutWrapper>
      } />
      <Route path="/Contact" element={
        <LayoutWrapper currentPageName="Contact">
          <Contact />
        </LayoutWrapper>
      } />
      <Route path="/Markets" element={
        <LayoutWrapper currentPageName="Markets">
          <Markets />
        </LayoutWrapper>
      } />
      <Route path="/Launch" element={
        <LayoutWrapper currentPageName="Launch">
          <Launch />
        </LayoutWrapper>
      } />
      <Route path="/AdminMultichain" element={
        <LayoutWrapper currentPageName="AdminMultichain">
          <AdminMultichain />
        </LayoutWrapper>
      } />
      <Route path="/Inventory" element={
        <LayoutWrapper currentPageName="Inventory">
          <Inventory />
        </LayoutWrapper>
      } />
      <Route path="/AdminCosmetics" element={
        <LayoutWrapper currentPageName="AdminCosmetics">
          <AdminCosmetics />
        </LayoutWrapper>
      } />
      <Route path="/AdminRewards" element={
        <LayoutWrapper currentPageName="AdminRewards">
          <AdminRewards />
        </LayoutWrapper>
      } />
      <Route path="/AdminCollusion" element={
        <LayoutWrapper currentPageName="AdminCollusion">
          <AdminCollusion />
        </LayoutWrapper>
      } />
      <Route path="/Arena" element={
        <LayoutWrapper currentPageName="Arena">
          <Arena />
        </LayoutWrapper>
      } />
      <Route path="/Arena/Snake" element={
        <LayoutWrapper currentPageName="Arena">
          <SnakeGame />
        </LayoutWrapper>
      } />
      <Route path="/Arena/Merge" element={
        <LayoutWrapper currentPageName="Arena">
          <MergeGame />
        </LayoutWrapper>
      } />
      <Route path="/Arena/Duel" element={
        <LayoutWrapper currentPageName="Arena">
          <DuelGame />
        </LayoutWrapper>
      } />
      <Route path="/Arena/NoCross" element={
        <LayoutWrapper currentPageName="Arena">
          <NoCrossGame />
        </LayoutWrapper>
      } />
      <Route path="/Arena/Soundtrack" element={
        <LayoutWrapper currentPageName="Arena">
          <Soundtrack />
        </LayoutWrapper>
      } />
      <Route path="/Arena/Rewards" element={
        <LayoutWrapper currentPageName="Arena">
          <Rewards />
        </LayoutWrapper>
      } />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </Suspense>
  );
};


function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <NavigationTracker />
          <AuthenticatedApp />
        </Router>
        <Suspense fallback={null}><Toaster /></Suspense>
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App