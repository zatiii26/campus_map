import { useEffect } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { AppShell } from './components/AppShell'
import { AdminFacilities } from './pages/AdminFacilities'
import { AdminFeedback } from './pages/AdminFeedback'
import { AdminLayout } from './pages/AdminLayout'
import { AdminAnnouncements } from './pages/AdminAnnouncements'
import { AdminOverview } from './pages/AdminOverview'
import { AdminStats } from './pages/AdminStats'
import { FacilitiesPage } from './pages/FacilitiesPage'
import { FeedbackPage } from './pages/FeedbackPage'
import { MapPage } from './pages/MapPage'
import { MyFeedbackPage } from './pages/MyFeedbackPage'
import { NotFound } from './pages/NotFound'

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
          <Route path="admin" element={<AdminLayout />}>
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
