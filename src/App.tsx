import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { FacilitiesPage } from './pages/FacilitiesPage'
import { FeedbackPage } from './pages/FeedbackPage'
import { MapPage } from './pages/MapPage'
import { MyFeedbackPage } from './pages/MyFeedbackPage'
import { NotFound } from './pages/NotFound'

// One request group for the entire console, shared by direct links and navigation.
const loadAdmin = () => import('./pages/adminBundle')
const AdminFacilities = lazy(async () => ({ default: (await loadAdmin()).AdminFacilities }))
const AdminFeedback = lazy(async () => ({ default: (await loadAdmin()).AdminFeedback }))
const AdminLayout = lazy(async () => ({ default: (await loadAdmin()).AdminLayout }))
const AdminAnnouncements = lazy(async () => ({ default: (await loadAdmin()).AdminAnnouncements }))
const AdminOverview = lazy(async () => ({ default: (await loadAdmin()).AdminOverview }))
const AdminStats = lazy(async () => ({ default: (await loadAdmin()).AdminStats }))

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
  }, [pathname])
  return null
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<AppShell />}>
          <Route index element={<MapPage />} />
          <Route path="facilities" element={<FacilitiesPage />} />
          <Route path="feedback" element={<FeedbackPage />} />
          <Route path="my-feedback" element={<MyFeedbackPage />} />
          <Route path="admin" element={<Suspense fallback={<p className="page" role="status">正在加载管理工作台…</p>}><AdminLayout /></Suspense>}>
            <Route index element={<AdminOverview />} />
            <Route path="facilities" element={<AdminFacilities />} />
            <Route path="feedback" element={<AdminFeedback />} />
            <Route path="announcements" element={<AdminAnnouncements />} />
            <Route path="stats" element={<AdminStats />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </>
  )
}
