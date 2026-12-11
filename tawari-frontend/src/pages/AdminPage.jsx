import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import './Pages.css'
import './Staff.css'

const TYPE_AR = { contact: 'تواصل', technical: 'دعم فني', password_reset: 'استعادة كلمة المرور' }
const fmt = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })

export default function AdminPage({ initialTab = 'staff' }) {
  const { user, loading } = useAuth()
  const [params] = useSearchParams()
  const agencyFilter = Number(params.get('agency')) || null
  const [tab, setTab] = useState(initialTab)
  const [staff, setStaff] = useState([])
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    try {
      setError('')
      const [s, m] = await Promise.all([api('/admin/staff'), api('/admin/messages')])
      setStaff(s)
      setMessages(m)
    } catch (e) {
      setError(e.message)
    }
  }, [])

  useEffect(() => { if (user?.role === 'admin') load() }, [user, load])

  if (loading) return <main className="pg" />
  if (!user) return <Navigate to="/login" state={{ from: '/admin' }} replace />
  if (user.role !== 'admin') {
    return <main className="pg"><div className="pg__card"><h1>للإدارة فقط</h1></div></main>
  }

  const setActive = async (id, active) => {
    try { await api(`/admin/staff/${id}/active`, { method: 'POST', body: { active } }); load() } catch (e) { setError(e.message) }
  }
  const remove = async (s, label) => {
    if (!window.confirm(`${label} حساب ${s.full_name}؟`)) return
    try { await api(`/admin/staff/${s.id}`, { method: 'DELETE' }); load() } catch (e) { setError(e.message) }
  }
  const done = async (id) => {
    try { await api(`/admin/messages/${id}/done`, { method: 'POST' }); load() } catch (e) { setError(e.message) }
  }
  const shown = agencyFilter ? staff.filter((s) => s.agency_id === agencyFilter) : staff
  const pending = staff.filter((s) => !s.is_active).length
  const newMsgs = messages.filter((m) => m.status === 'new').length

  return (
    <main className="pg">
      <div className="pg__card pg__card--wide" style={{ maxWidth: 1000 }}>
        <h1>{tab === 'messages' ? 'رسائل التواصل والدعم' : 'إدارة الجهات'}</h1>
        <div className="tabs">
          <button className={tab === 'staff' ? 'on' : ''} onClick={() => setTab('staff')}>حسابات الجهات ({pending} منتظر)</button>
          <button className={tab === 'messages' ? 'on' : ''} onClick={() => setTab('messages')}>الرسائل ({newMsgs} جديدة)</button>
        </div>
        {tab === 'staff' && agencyFilter && (
          <p className="meta" style={{ marginBottom: 12 }}>
            عرض حسابات جهة: <b>{shown[0]?.agency_name || '—'}</b> · <Link to="/admin" style={{ color: 'var(--color1)', fontWeight: 800 }}>عرض كل الجهات</Link>
          </p>
        )}
        {error && <div className="err">{error}</div>}

        {tab === 'staff' && (
          <>
            {shown.length === 0 && <p className="pg__sub">مفيش حسابات موظفين.</p>}
            {shown.map((s) => (
              <div key={s.id} className="dup" style={{ background: s.is_active ? '#fff' : '#fff7f7' }}>
                <div className="dup__top">
                  <span>{s.full_name}</span>
                  <span className={`badge ${s.is_active ? 'badge--resolved' : 'badge--in_progress'}`}>{s.is_active ? 'مفعّل' : 'في انتظار الموافقة'}</span>
                </div>
                <p className="meta">الجهة: {s.agency_name || '—'} · <span dir="ltr">{s.phone}</span> {s.email && `· ${s.email}`}</p>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {s.is_active ? (
                    <>
                      <button className="btn btn--sm btn--ghost" onClick={() => setActive(s.id, false)}>إيقاف الحساب</button>
                      <button className="btn btn--sm btn--ghost" onClick={() => remove(s, 'حذف')}>حذف</button>
                    </>
                  ) : (
                    <>
                      <button className="btn btn--sm" onClick={() => setActive(s.id, true)}>قبول وتفعيل</button>
                      <button className="btn btn--sm btn--ghost" onClick={() => remove(s, 'رفض')}>رفض</button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </>
        )}

        {tab === 'messages' && (
          <>
            {messages.length === 0 && <p className="pg__sub">مفيش رسائل.</p>}
            {messages.map((m) => (
              <div key={m.id} className="dup" style={{ background: m.status === 'new' ? '#fff7f7' : '#fff' }}>
                <div className="dup__top">
                  <span>{TYPE_AR[m.type] || m.type}{m.subject ? ` — ${m.subject}` : ''}</span>
                  <small className="meta">{fmt(m.created_at)}</small>
                </div>
                <p className="meta">{m.full_name || 'بدون اسم'} {m.phone && <span dir="ltr">· {m.phone}</span>} {m.email && <span dir="ltr">· {m.email}</span>}</p>
                <p style={{ margin: '8px 0' }}>{m.message}</p>
                {m.status === 'new' && <button className="btn btn--sm btn--ghost" onClick={() => done(m.id)}>تم التعامل معها</button>}
              </div>
            ))}
          </>
        )}
      </div>
    </main>
  )
}
