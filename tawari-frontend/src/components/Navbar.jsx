import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import logo from '../assets/logo.png'
import userIcon from '../assets/icon-user.svg'
import { useAuth } from '../auth'
import Icon from './Icons'
import NotificationBell from './NotificationBell'
import './Navbar.css'
import './NavExtras.css'
import '../pages/Auth.css'

// الروابط حسب نوع الحساب (الترتيب هنا = من اليمين لليسار)
const CITIZEN_LINKS = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/services', label: 'الخدمات' },
  { to: '/track', label: 'متابعة البلاغات' },
  { to: '/contact', label: 'تواصل معنا' },
]
const STAFF_LINKS = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/staff/reports', label: 'البلاغات' },
  { to: '/staff', label: 'لوحة التحكم', end: true },
  { to: '/contact', label: 'تواصل معنا' },
]
const ADMIN_LINKS = [
  { to: '/', label: 'الرئيسية', end: true },
  { to: '/admin', label: 'الجهات', end: true },
  { to: '/admin/dashboard', label: 'لوحة التحكم' },
  { to: '/admin/messages', label: 'تواصل معنا' },
]

export default function Navbar() {
  const { user, agency } = useAuth()
  const navigate = useNavigate()
  const [chooser, setChooser] = useState(false)
  const pick = (type) => {
    setChooser(false)
    navigate(`/login?type=${type}`)
  }

  const links = user?.role === 'agency_staff' ? STAFF_LINKS : user?.role === 'admin' ? ADMIN_LINKS : CITIZEN_LINKS
  const agencyImg = user?.role === 'agency_staff' ? agency?.meta?.img : null

  return (
    <header className="navbar">
      <div className="navbar__main">
        <Link to="/" className="navbar__brand">
          <span className="navbar__logo">
            <img src={logo} alt="" />
          </span>
          <span className="navbar__name">طوارئ</span>
        </Link>

        <nav className="navbar__links">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} end={l.end} className={({ isActive }) => (isActive ? 'active' : '')}>
              {l.label}
            </NavLink>
          ))}
        </nav>
      </div>

      {user ? (
        <div className="navbar__right">
          <NotificationBell />
          <Link to="/account" className="navbar__me" title="حسابي">
            {agencyImg ? (
              <img src={agencyImg} alt="" className="navbar__avatar" />
            ) : (
              <img src={userIcon} alt="" width="36" height="36" className="navbar__avatar navbar__avatar--plain" />
            )}
            <span className="navbar__who">
              <b>{user.full_name}</b>
              {user.role === 'agency_staff' && agency && <small>{agency.name_ar}</small>}
              {user.role === 'admin' && <small>الإدارة</small>}
            </span>
          </Link>
        </div>
      ) : (
        <button type="button" className="navbar__login" onClick={() => setChooser(true)}>
          <img src={userIcon} alt="" width="36" height="36" />
          <span>تسجيل دخول</span>
        </button>
      )}

      {chooser && (
        <div className="md-back" onMouseDown={(e) => e.target === e.currentTarget && setChooser(false)}>
          <div className="md" role="dialog" aria-modal="true">
            <button type="button" className="md__x" onClick={() => setChooser(false)} aria-label="إغلاق"><Icon name="close" size={16} /></button>
            <h2>تسجيل الدخول</h2>
            <p className="md__sub">اختر نوع حسابك للمتابعة</p>
            <button type="button" className="md-opt" onClick={() => pick('citizen')}>
              <span className="md-opt__ic"><Icon name="user" size={22} color="#fff" /></span>
              <span><b>مواطن</b><small>للإبلاغ عن الحالات ومتابعة بلاغاتك</small></span>
            </button>
            <button type="button" className="md-opt" onClick={() => pick('staff')}>
              <span className="md-opt__ic"><Icon name="building" size={22} color="#fff" /></span>
              <span><b>موظف جهة</b><small>للجهات المختصة وإدارة البلاغات الواردة</small></span>
            </button>
          </div>
        </div>
      )}
    </header>
  )
}
