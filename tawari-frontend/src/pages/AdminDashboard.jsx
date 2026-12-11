import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { metaForAgency } from '../agencyMeta'
import './Pages.css'
import './StaffDashboard.css'
import './AdminDashboard.css'

const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0)

export default function AdminDashboard() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (user?.role !== 'admin') return undefined
    let off = false
    const load = () =>
      api('/admin/stats')
        .then((d) => { if (!off) { setRows(d); setError('') } })
        .catch((e) => { if (!off) setError(e.message) })
    load()
    const t = setInterval(load, 30000)
    return () => { off = true; clearInterval(t) }
  }, [user])

  if (loading) return <main className="pg pg--dash" />
  if (!user) return <Navigate to="/login" state={{ from: '/admin/dashboard' }} replace />
  if (user.role !== 'admin') {
    return <main className="pg"><div className="pg__card"><h1>للإدارة فقط</h1></div></main>
  }

  return (
    <main className="pg pg--dash">
      <section className="sd">
        <div className="sd__head">
          <div className="sd__title">
            <div>
              <h1>لوحة تحكم الإدارة</h1>
              <p>إحصائيات البلاغات لكل الجهات</p>
            </div>
          </div>
        </div>
        {error && <div className="err">{error}</div>}

        {rows && (
          <div className="ad__sum">
            <div><b>{sum(rows, 'total')}</b><span>إجمالي البلاغات</span></div>
            <div><b>{sum(rows, 'pending')}</b><span>قيد الانتظار</span></div>
            <div><b>{sum(rows, 'in_progress')}</b><span>قيد التنفيذ</span></div>
            <div><b>{sum(rows, 'resolved')}</b><span>تم حلها</span></div>
          </div>
        )}

        {!rows && !error && <p className="muted">جاري التحميل...</p>}

        <div className="ad__grid">
          {rows?.map((r) => {
            const meta = metaForAgency(r)
            return (
              <button key={r.id} type="button" className="ad__card" onClick={() => navigate(`/admin?agency=${r.id}`)} title="عرض حسابات الجهة">
                <div className="ad__top">
                  {meta ? <img src={meta.img} alt="" style={meta.flip ? { transform: 'scaleX(-1)' } : undefined} /> : <span className="ad__noimg" />}
                  <h2>{r.name_ar}</h2>
                </div>
                <div className="ad__total"><b>{r.total}</b><span>إجمالي البلاغات المستلمة</span></div>
                <div className="ad__row">
                  <div className="ad__chip ad__chip--ok"><b>{r.resolved}</b><span>تم حلها</span></div>
                  <div className="ad__chip ad__chip--wait"><b>{r.pending}</b><span>قيد الانتظار</span></div>
                  <div className="ad__chip ad__chip--prog"><b>{r.in_progress}</b><span>قيد التنفيذ</span></div>
                </div>
              </button>
            )
          })}
        </div>
      </section>
    </main>
  )
}
