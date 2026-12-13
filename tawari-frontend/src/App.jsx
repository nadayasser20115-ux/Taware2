import { Routes, Route, useLocation } from 'react-router-dom'
import { AuthProvider } from './auth'
import Navbar from './components/Navbar'
import AlertSounds from './components/AlertSounds'
import OfflineSync from './components/OfflineSync'
import Footer from './components/Footer'
import HomePage from './pages/HomePage'
import Services from './pages/Services'
import AuthPage from './pages/AuthPage'
import ReportPage from './pages/ReportPage'
import SosPage from './pages/SosPage'
import SosTrackPage from './pages/SosTrackPage'
import TrackPage from './pages/TrackPage'
import StaffPage from './pages/StaffPage'
import StaffReportsPage from './pages/StaffReportsPage'
import AdminDashboard from './pages/AdminDashboard'
import NotificationsPage from './pages/NotificationsPage'
import ContactPage from './pages/ContactPage'
import SupportPage from './pages/SupportPage'
import AccountPage from './pages/AccountPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import TermsPage from './pages/TermsPage'
import AdminPage from './pages/AdminPage'
import NotificationSettingsPage from './pages/NotificationSettingsPage'

// صفحة مؤقتة لحد ما نبني باقي الشاشات
function ComingSoon() {
  return (
    <main
      style={{
        minHeight: '60vh',
        display: 'grid',
        placeItems: 'center',
        fontSize: 24,
        fontWeight: 700,
        color: '#66758c',
      }}
    >
      هذه الصفحة قيد الإنشاء
    </main>
  )
}

export default function App() {
  const { pathname } = useLocation()
  const bare = pathname === '/login' || pathname === '/register'
  return (
    <AuthProvider>
      {!bare && <Navbar />}
      <AlertSounds />
      <OfflineSync />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/services" element={<Services />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/register" element={<AuthPage mode="register" />} />
        <Route path="/report" element={<ReportPage />} />
        <Route path="/sos" element={<SosPage />} />
        <Route path="/sos/track" element={<SosTrackPage />} />
        <Route path="/track" element={<TrackPage />} />
        <Route path="/staff" element={<StaffPage />} />
        <Route path="/staff/reports" element={<StaffReportsPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route path="/support" element={<SupportPage />} />
        <Route path="/account" element={<AccountPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/admin/messages" element={<AdminPage initialTab="messages" />} />
        <Route path="/notification-settings" element={<NotificationSettingsPage />} />
        <Route path="*" element={<ComingSoon />} />
      </Routes>
      {!bare && <Footer />}
    </AuthProvider>
  )
}
