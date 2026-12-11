import { useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { api, STATUS_AR } from '../api'
import { useAuth } from '../auth'
import Icon from '../components/Icons'
import Modal from '../components/Modal'
import './Auth.css'

const localPhone = (p) => (p ? String(p).replace(/^\+20/, '0') : '')
const fmtDate = (d) => new Date(d).toLocaleDateString('ar-EG', { year: 'numeric', month: '2-digit', day: '2-digit' })

// ===== تعديل بيانات الحساب =====
function EditModal({ user, onClose, onSaved }) {
  const [f, setF] = useState({ full_name: user.full_name || '', phone: localPhone(user.phone), email: user.email || '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    setErr('')
    setBusy(true)
    try {
      const u = await api('/account', { method: 'PATCH', body: f })
      onSaved(u)
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="تعديل بيانات الحساب" sub="حدّث بياناتك الشخصية ليسهل التواصل معك." onClose={onClose}>
      {err && <div className="md-err">{err}</div>}
      <form onSubmit={save}>
        <label className="md-fld"><span>الاسم بالكامل</span><input value={f.full_name} onChange={set('full_name')} placeholder="اكتب اسمك" required /></label>
        <label className="md-fld"><span>رقم الهاتف</span><input value={f.phone} onChange={set('phone')} dir="ltr" style={{ textAlign: 'right' }} placeholder="01XXXXXXXXX" required /></label>
        <label className="md-fld"><span>البريد الإلكتروني</span><input type="email" value={f.email} onChange={set('email')} dir="ltr" style={{ textAlign: 'right' }} placeholder="name@example.com" /></label>
        <div className="md-btns">
          <button className="md-btn md-btn--red" disabled={busy}>{busy ? 'لحظة...' : 'حفظ التغييرات'}</button>
          <button type="button" className="md-btn md-btn--line" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  )
}

// ===== تغيير كلمة المرور =====
function PasswordModal({ onClose, onSaved }) {
  const [f, setF] = useState({ cur: '', next: '', again: '' })
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value })
  const save = async (e) => {
    e.preventDefault()
    setErr('')
    if (f.next.length < 8) return setErr('كلمة المرور الجديدة لازم تكون 8 أحرف على الأقل')
    if (f.next !== f.again) return setErr('كلمتا المرور الجديدتان غير متطابقتين')
    setBusy(true)
    try {
      await api('/account/change-password', { method: 'POST', body: { current_password: f.cur, new_password: f.next } })
      onSaved()
    } catch (x) {
      setErr(x.message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="تغيير كلمة المرور" sub="اختر كلمة مرور قوية لا تقل عن 8 أحرف." onClose={onClose}>
      {err && <div className="md-err">{err}</div>}
      <form onSubmit={save}>
        <label className="md-fld"><span>كلمة المرور الحالية</span><input type="password" value={f.cur} onChange={set('cur')} placeholder="أدخل كلمة المرور الحالية" required /></label>
        <label className="md-fld"><span>كلمة المرور الجديدة</span><input type="password" value={f.next} onChange={set('next')} placeholder="أدخل كلمة المرور الجديدة" minLength={8} required /></label>
        <label className="md-fld"><span>تأكيد كلمة المرور</span><input type="password" value={f.again} onChange={set('again')} placeholder="أعد كتابة كلمة المرور الجديدة" minLength={8} required /></label>
        <div className="md-btns">
          <button className="md-btn md-btn--red" disabled={busy}>{busy ? 'لحظة...' : 'تحديث كلمة المرور'}</button>
          <button type="button" className="md-btn md-btn--line" onClick={onClose}>إلغاء</button>
        </div>
      </form>
    </Modal>
  )
}

// ===== إعدادات الإشعارات =====
// الأول محفوظ في السيرفر (notify_status_updates). الاتنين التانيين محفوظين على الجهاز بس لحد ما يتضاف لهم عمود في الداتابيز.
const LOCAL_KEY = 'tawari_notify_local'
function NotifyModal({ user, onClose }) {
  const [status, setStatus] = useState(null)
  const [local, setLocal] = useState(() => {
    try { return { agencies: true, nearby: false, ...JSON.parse(localStorage.getItem(`${LOCAL_KEY}_${user.id}`) || '{}') } } catch { return { agencies: true, nearby: false } }
  })
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api('/account/notification-settings').then((d) => setStatus(!!d.notify_status_updates)).catch((e) => setMsg({ err: true, text: e.message }))
  }, [])

  const save = async () => {
    setBusy(true)
    setMsg(null)
    try {
      if (status !== null) await api('/account/notification-settings', { method: 'PATCH', body: { notify_status_updates: status } })
      try { localStorage.setItem(`${LOCAL_KEY}_${user.id}`, JSON.stringify(local)) } catch { /* ignore */ }
      setMsg({ text: 'تم حفظ الإعدادات' })
    } catch (e) {
      setMsg({ err: true, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  const Row = ({ label, on, set, disabled }) => (
    <button type="button" className="md-tg" style={{ width: '100%', color: '#fff', cursor: disabled ? 'default' : 'pointer' }} disabled={disabled} onClick={() => set(!on)} role="switch" aria-checked={!!on}>
      <span>{label}</span>
      <span className={'md-sw' + (on ? ' on' : '')} />
    </button>
  )

  return (
    <Modal title="إعدادات الإشعارات" sub="اختر الإشعارات التي تريد استلامها." onClose={onClose}>
      {msg && <div className={msg.err ? 'md-err' : 'md-ok'}>{msg.text}</div>}
      <Row label="تحديثات حالة البلاغ" on={status} set={setStatus} disabled={status === null} />
      <Row label="رسائل الجهات المختصة" on={local.agencies} set={(v) => setLocal({ ...local, agencies: v })} />
      <Row label="تنبيهات الطوارئ بالقرب منك" on={local.nearby} set={(v) => setLocal({ ...local, nearby: v })} />
      <button type="button" className="md-btn md-btn--red" style={{ width: '100%', marginTop: 6 }} disabled={busy} onClick={save}>
        {busy ? 'لحظة...' : 'حفظ الإعدادات'}
      </button>
    </Modal>
  )
}

function TrustRing({ score }) {
  const r = 62
  const c = 2 * Math.PI * r
  const val = score == null ? 0 : Math.max(0, Math.min(100, score))
  return (
    <div className="ac-ring">
      <svg width="150" height="150" viewBox="0 0 150 150">
        <circle cx="75" cy="75" r={r} fill="none" stroke="#5b6f93" strokeWidth="9" />
        <circle cx="75" cy="75" r={r} fill="none" stroke="#c9d6ec" strokeWidth="9" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - (score == null ? 0.25 : val / 100))} />
      </svg>
      <b>{score == null ? '--%' : `${Math.round(val)}%`}</b>
    </div>
  )
}

export default function AccountPage() {
  const { user, setUser, loading, logout } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const [modal, setModal] = useState(params.get('m') || null)
  const [trust, setTrust] = useState(null)
  const [reports, setReports] = useState(null)
  const [toast, setToast] = useState('')

  useEffect(() => {
    if (!user) return
    api('/auth/me').then((m) => setTrust(m.trust_score ?? null)).catch(() => {})
    api('/reports/mine').then(setReports).catch(() => setReports([]))
  }, [user?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <main className="ac" />
  if (!user) return <Navigate to="/login" state={{ from: '/account' }} replace />

  const open = (m) => { setModal(m); if (params.get('m')) setParams({}) }
  const close = () => { setModal(null); if (params.get('m')) setParams({}) }
  const flash = (t) => { setToast(t); setTimeout(() => setToast(''), 3500) }

  const hasReports = (reports || []).length > 0
  const score = hasReports && trust != null ? Number(trust) : null
  const label = score == null ? 'غير محدد بعد' : score >= 70 ? 'ثقة عالية' : score >= 40 ? 'ثقة متوسطة' : 'ثقة منخفضة'

  return (
    <main className="ac">
      <div className="ac__in">
        <div className="ac__head">
          <h1><Icon name="user" size={30} /> الملف الشخصي</h1>
          <button type="button" className="ac__out" onClick={() => { logout(); navigate('/') }}>تسجيل الخروج</button>
        </div>
        {toast && <div className="au-ok" style={{ marginBottom: 14 }}>{toast}</div>}

        <div className="ac__grid">
          <section className="ac-card">
            <div className="ac-card__h"><span><Icon name="shieldCheck" size={24} /> درجة الثقة</span></div>
            <div className="ac-card__b" style={{ textAlign: 'center' }}>
              <TrustRing score={score} />
              <span className="ac-pill">{label}</span>
              <div className="ac-note"><Icon name="info" size={15} /> ابدأ باستخدام الخدمة لزيادة درجة الثقة</div>
            </div>
          </section>

          <section className="ac-card">
            <div className="ac-card__h"><span><Icon name="edit" size={22} /> بيانات المواطن</span></div>
            <div className="ac-card__b ac-prof">
              <div className="ac-info">
                <div><span>الاسم بالكامل:</span><b>{user.full_name || '–'}</b></div>
                <div><span>رقم الهاتف:</span><b dir="ltr">{localPhone(user.phone) || '–'}</b></div>
                <div><span>البريد الإلكتروني:</span><b>{user.email || '–'}</b></div>
              </div>
              <div className="ac-av">
                <span><Icon name="user" size={64} stroke={2.4} /></span>
                {user.role === 'agency_staff' ? 'موظف جهة' : user.role === 'admin' ? 'مدير النظام' : 'مواطن'}
              </div>
            </div>
          </section>

          <section className="ac-card">
            <div className="ac-card__h"><span><Icon name="gear" size={24} /> إعدادات الحساب</span></div>
            <div className="ac-card__b" style={{ padding: 8 }}>
              <button type="button" className="ac-set" onClick={() => open('edit')}><span><Icon name="edit" size={19} /> تعديل بيانات الحساب</span><Icon name="chevronLeft" size={16} /></button>
              <button type="button" className="ac-set" onClick={() => open('password')}><span><Icon name="lock" size={19} /> تغيير كلمة المرور</span><Icon name="chevronLeft" size={16} /></button>
              <button type="button" className="ac-set" onClick={() => open('notify')}><span><Icon name="bell" size={19} /> إعدادات الإشعارات</span><Icon name="chevronLeft" size={16} /></button>
            </div>
          </section>

          <section className="ac-card">
            <div className="ac-card__h"><span><Icon name="history" size={24} /> البلاغات السابقة</span></div>
            <div className="ac-card__b">
              {reports === null ? (
                <p className="ac-empty">جاري التحميل...</p>
              ) : !hasReports ? (
                <p className="ac-empty"><Icon name="doc" size={44} />لا توجد بلاغات سابقة.</p>
              ) : (
                reports.slice(0, 6).map((r) => (
                  <Link key={r.id} to={`/track?code=${r.tracking_code}`} className="ac-rep">
                    <span><b>{r.tracking_code}</b><small>{r.agency_name_ar} · {fmtDate(r.created_at)}</small></span>
                    <em>{STATUS_AR[r.status] || r.status}</em>
                  </Link>
                ))
              )}
            </div>
          </section>
        </div>
      </div>

      {modal === 'edit' && <EditModal user={user} onClose={close} onSaved={(u) => { setUser({ ...user, ...u }); close(); flash('تم حفظ التعديلات') }} />}
      {modal === 'password' && <PasswordModal onClose={close} onSaved={() => { close(); flash('تم تغيير كلمة المرور') }} />}
      {modal === 'notify' && <NotifyModal user={user} onClose={close} />}
    </main>
  )
}
