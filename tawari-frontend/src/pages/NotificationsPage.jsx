import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import './Pages.css'

const fmt = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })

export default function NotificationsPage() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [items, setItems] = useState([])
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user) return
    api('/notifications').then(setItems).catch((e) => setError(e.message))
  }, [user])

  if (loading) return <main className="pg" />
  if (!user) return <Navigate to="/login" state={{ from: '/notifications' }} replace />

  const readAll = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' })
      setItems(items.map((i) => ({ ...i, is_read: true })))
      window.dispatchEvent(new Event('tawari:notifications'))
    } catch (e) {
      setError(e.message)
    }
  }
  const read = async (n) => {
    if (!n.is_read) {
      try {
        await api(`/notifications/${n.id}/read`, { method: 'POST' })
        setItems((list) => list.map((i) => (i.id === n.id ? { ...i, is_read: true } : i)))
        window.dispatchEvent(new Event('tawari:notifications'))
      } catch { /* ignore */ }
    }
    // إشعار معاه لينك داخلي (مثلاً رد الدعم الفني) → يفتح المحادثة المقصودة
    if (n.link_url && n.link_url.startsWith('/') && !n.link_url.startsWith('//')) navigate(n.link_url)
  }

  return (
    <main className="pg">
      <div className="pg__card pg__card--wide">
        <h1>الإشعارات</h1>
        {error && <div className="err">{error}</div>}
        {items.length > 0 && (
          <button className="btn btn--sm btn--ghost" onClick={readAll} style={{ marginBottom: 16 }}>تعليم الكل كمقروء</button>
        )}
        {items.length === 0 && !error && <p className="pg__sub">مفيش إشعارات.</p>}
        {items.map((n) => (
          <div key={n.id} className="dup" onClick={() => read(n)} style={{ background: n.is_read ? '#fff' : '#fff7f7', cursor: 'pointer' }}>
            <div className="dup__top">
              <span>{n.title_ar}</span>
              <small className="meta">{fmt(n.created_at)}</small>
            </div>
            <p className="meta">{n.body_ar}</p>
            {n.link_url && <small style={{ color: 'var(--color1)', fontWeight: 800 }}>{n.contact_message_id ? 'اضغط لفتح المحادثة ←' : 'اضغط لفتح البلاغ ←'}</small>}
          </div>
        ))}
        <p className="meta" style={{ marginTop: 16 }}><Link to="/track" style={{ color: 'var(--color1)', fontWeight: 800 }}>متابعة بلاغاتي</Link> · <Link to="/notification-settings" style={{ color: 'var(--color1)', fontWeight: 800 }}>إعدادات الإشعارات</Link></p>
      </div>
    </main>
  )
}
