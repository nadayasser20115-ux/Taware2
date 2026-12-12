import { useCallback, useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'

export default function NotificationBell() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const [count, setCount] = useState(0)

  const load = useCallback(() => {
    api('/notifications/unread-count')
      .then((d) => setCount(d.count || 0))
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (!user) {
      setCount(0)
      return undefined
    }
    load()
    const timer = setInterval(load, 20000)
    window.addEventListener('tawari:notifications', load)
    window.addEventListener('tawari:alerts-new', load)
    window.addEventListener('focus', load)
    return () => {
      clearInterval(timer)
      window.removeEventListener('tawari:notifications', load)
      window.removeEventListener('tawari:alerts-new', load)
      window.removeEventListener('focus', load)
    }
  }, [user, load, pathname])

  if (!user) return null
  return (
    <Link to="/notifications" className="bell" aria-label={count ? `الإشعارات (${count} غير مقروءة)` : 'الإشعارات'} title="الإشعارات">
      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 8a6 6 0 10-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
        <path d="M13.7 21a2 2 0 01-3.4 0" />
      </svg>
      {count > 0 && <span className="bell__badge">{count > 99 ? '99+' : count}</span>}
    </Link>
  )
}
