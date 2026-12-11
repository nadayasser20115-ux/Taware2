import { Navigate, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth'
import StaffDashboard from './StaffDashboard'
import './Pages.css'
import './StaffDashboard.css'

// لوحة التحكم فقط (إدارة البلاغات في صفحة منفصلة: /staff/reports)
export default function StaffPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()

  if (loading) return <main className="pg pg--dash" />
  if (!user) return <Navigate to="/login" state={{ from: '/staff' }} replace />
  if (user.role !== 'agency_staff') {
    return (
      <main className="pg">
        <div className="pg__card"><h1>للموظفين فقط</h1><p className="pg__sub">الصفحة دي متاحة لحسابات الجهات بعد تفعيلها.</p></div>
      </main>
    )
  }
  return (
    <main className="pg pg--dash">
      <StaffDashboard onOpen={(id) => navigate(`/staff/reports?open=${id}`)} />
    </main>
  )
}
