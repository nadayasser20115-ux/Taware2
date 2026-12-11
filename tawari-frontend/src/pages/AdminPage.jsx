import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { metaForAgency } from '../agencyMeta'
import Modal from '../components/Modal'
import Icon from '../components/Icons'
import './Pages.css'
import './Staff.css'
import './AdminDashboard.css'

const fmt = (d) => (d ? new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '—')
const fmtDay = (d) => (d ? new Date(d).toLocaleDateString('ar-EG', { dateStyle: 'medium' }) : '—')

const TYPE_AR = { contact: 'تواصل', technical: 'دعم فني', password_reset: 'استعادة كلمة المرور' }

// نوع الجهة (من نوع الأيقونة/الاسم المسجّل للجهة)
const AUTH_TYPE = {
  medical: 'طوارئ طبية وإسعاف',
  gas: 'طوارئ الغاز',
  electricity: 'طوارئ الكهرباء',
  water: 'طوارئ المياه والصرف',
  traffic: 'المرور',
  police: 'الشرطة والأمن',
  fire: 'المطافئ والحماية المدنية',
  council: 'مجلس المدينة والخدمات المحلية',
}
const STATUS = {
  pending: { label: 'قيد الانتظار', cls: 'ap-st--pending' },
  approved: { label: 'معتمد', cls: 'ap-st--approved' },
  rejected: { label: 'مرفوض', cls: 'ap-st--rejected' },
  suspended: { label: 'موقوف', cls: 'ap-st--suspended' },
}
const STAFF_TABS = [
  { key: 'all', label: 'كل الجهات' },
  { key: 'pending', label: 'طلبات التسجيل' },
  { key: 'approved', label: 'المعتمدة' },
  { key: 'suspended', label: 'الموقوفة' },
  { key: 'rejected', label: 'المرفوضة' },
]
const CONFIRM = {
  suspend: { title: 'إيقاف الحساب', verb: 'إيقاف', text: 'الحساب هيتوقف مؤقتًا ومش هيقدر يدخل أو يدير البلاغات لحد ما تعيدي تفعيله.' },
  reject: { title: 'رفض الطلب', verb: 'رفض', text: 'طلب التسجيل هيتعلّم مرفوض ولن يقدر صاحبه يدخل.' },
  delete: { title: 'حذف الحساب', verb: 'حذف', text: 'الحساب هيتشال نهائيًا من النظام ولا يمكن استرجاعه من الواجهة. البلاغات وسجل الحالات والرسائل المرتبطة بيه هتفضل محفوظة.' },
}

const meta = (s) => metaForAgency({ name_ar: s.agency_name })
const typeOf = (s) => AUTH_TYPE[meta(s)?.key] || 'جهة حكومية'

export default function AdminPage({ initialTab = 'staff' }) {
  const { user, loading } = useAuth()
  const [params] = useSearchParams()
  // كل صفحة ليها محتواها المستقل: /admin = الجهات بس، /admin/messages = الرسائل بس
  const tab = initialTab
  const [error, setError] = useState('')
  const [flash, setFlash] = useState('')
  const isAdmin = user?.role === 'admin'


  // ===== الجهات =====
  const [staff, setStaff] = useState([])
  const [staffTab, setStaffTab] = useState('all')
  const [q, setQ] = useState('')
  const [agencyId, setAgencyId] = useState(Number(params.get('agency')) || '')
  const [busyId, setBusyId] = useState(null)
  const [confirm, setConfirm] = useState(null) // { kind, acc }
  const [details, setDetails] = useState(null) // { acc, data }

  const loadStaff = useCallback(async () => {
    try { setStaff(await api('/admin/staff')) } catch (e) { setError(e.message) }
  }, [])

  // ===== الرسائل =====
  const [aud, setAud] = useState('citizen')
  const [mFilter, setMFilter] = useState('all')
  const [messages, setMessages] = useState([])
  const [summary, setSummary] = useState({ citizen: { unread: 0, total: 0 }, authority: { unread: 0, total: 0 } })
  const [openId, setOpenId] = useState(null)
  const [conv, setConv] = useState(null)
  const [reply, setReply] = useState('')
  const [sending, setSending] = useState(false)
  const deepLinked = useRef(false)

  const loadMessages = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([api(`/admin/messages?audience=${aud}`), api('/admin/messages/summary')])
      setMessages(list)
      setSummary(sum)
    } catch (e) { setError(e.message) }
  }, [aud])

  // بنحمّل ونحدّث بيانات الصفحة الحالية بس
  useEffect(() => {
    if (!isAdmin) return undefined
    const run = tab === 'staff' ? loadStaff : loadMessages
    run()
    const t = setInterval(run, 20000)
    return () => clearInterval(t)
  }, [isAdmin, tab, loadStaff, loadMessages])

  // لما نبدّل بين الصفحتين نفضّي أي حالة مفتوحة من التانية
  useEffect(() => {
    setError('')
    setFlash('')
    setOpenId(null)
    setConv(null)
    setConfirm(null)
    setDetails(null)
  }, [tab])

  const markRead = useCallback(async (id) => {
    try {
      await api(`/admin/messages/${id}/read`, { method: 'POST' })
      setMessages((l) => l.map((m) => (m.id === id ? { ...m, is_read: true } : m)))
      window.dispatchEvent(new Event('tawari:notifications')) // يحدّث عدّاد الجرس
      api('/admin/messages/summary').then(setSummary).catch(() => {})
    } catch { /* ignore */ }
  }, [])

  const openConv = useCallback(async (id, force) => {
    setReply('')
    setFlash('')
    if (openId === id && !force) { setOpenId(null); setConv(null); return }
    setOpenId(id)
    setConv(null)
    try {
      const c = await api(`/admin/messages/${id}`)
      setConv(c)
      if (!c.is_read) markRead(id)
    } catch (e) { setError(e.message) }
  }, [openId, markRead])

  // فتح رسالة من إشعار (?msg=ID): نروح لقسمها الصح ونفتحها
  useEffect(() => {
    const id = params.get('msg')
    if (!isAdmin || tab !== 'messages' || !id || deepLinked.current) return
    deepLinked.current = true
    api(`/admin/messages/${id}`)
      .then((c) => {
        setAud(c.audience)
        setOpenId(id)
        setConv(c)
        if (!c.is_read) markRead(id)
        setTimeout(() => document.getElementById(`ap-m-${id}`)?.scrollIntoView({ block: 'center' }), 400)
      })
      .catch((e) => setError(e.message))
  }, [isAdmin, tab, params, markRead])

  const sendReply = async () => {
    const body = reply.trim()
    if (!body || !openId) return
    setSending(true)
    setError('')
    setFlash('')
    try {
      const r = await api(`/admin/messages/${openId}/reply`, { method: 'POST', body: { body } })
      setReply('')
      setFlash(r.notified ? 'تم إرسال الرد وإشعار صاحب الرسالة' : 'تم حفظ الرد (صاحب الرسالة زائر بدون حساب، فمفيش إشعار داخل الموقع)')
      setConv(await api(`/admin/messages/${openId}`))
      loadMessages()
    } catch (e) { setError(e.message) } finally { setSending(false) }
  }
  const markDone = async (id) => {
    try { await api(`/admin/messages/${id}/done`, { method: 'POST' }); setConv((c) => (c && c.id === id ? { ...c, status: 'done' } : c)); loadMessages() } catch (e) { setError(e.message) }
  }

  // ===== إجراءات الجهات =====
  const runStatus = async (acc, action, okText) => {
    setBusyId(acc.id)
    setError('')
    try {
      await api(`/admin/staff/${acc.id}/status`, { method: 'POST', body: { action } })
      setFlash(okText)
      await loadStaff()
    } catch (e) { setError(e.message); loadStaff() } finally { setBusyId(null) }
  }
  const runDelete = async (acc) => {
    setBusyId(acc.id)
    setError('')
    try {
      await api(`/admin/staff/${acc.id}`, { method: 'DELETE' })
      setFlash('تم حذف الحساب')
      await loadStaff()
    } catch (e) { setError(e.message) } finally { setBusyId(null) }
  }
  const doConfirm = async () => {
    const { kind, acc } = confirm
    setConfirm(null)
    if (kind === 'delete') await runDelete(acc)
    else await runStatus(acc, kind, kind === 'suspend' ? 'تم إيقاف الحساب' : 'تم رفض الطلب')
  }
  const showDetails = async (acc) => {
    setDetails({ acc, data: null })
    try { setDetails({ acc, data: await api(`/admin/staff/${acc.id}`) }) } catch (e) { setDetails(null); setError(e.message) }
  }

  const counts = useMemo(() => {
    const c = { all: staff.length, pending: 0, approved: 0, suspended: 0, rejected: 0 }
    staff.forEach((s) => { c[s.account_status] = (c[s.account_status] || 0) + 1 })
    return c
  }, [staff])

  const agencies = useMemo(() => {
    const m = new Map()
    staff.forEach((s) => { if (s.agency_id) m.set(s.agency_id, s.agency_name) })
    return [...m.entries()]
  }, [staff])

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase()
    return staff.filter((s) => {
      if (staffTab !== 'all' && s.account_status !== staffTab) return false
      if (agencyId && s.agency_id !== Number(agencyId)) return false
      if (!term) return true
      return [s.full_name, s.agency_name, s.phone, s.email, typeOf(s)].some((v) => String(v || '').toLowerCase().includes(term))
    })
  }, [staff, staffTab, q, agencyId])

  const shownMsgs = useMemo(() => messages.filter((m) => {
    if (mFilter === 'unread') return !m.is_read
    if (mFilter === 'waiting') return m.replies_count === 0
    return true
  }), [messages, mFilter])

  if (loading) return <main className="pg" />
  if (!user) return <Navigate to="/login" state={{ from: '/admin' }} replace />
  if (!isAdmin) return <main className="pg"><div className="pg__card"><h1>للإدارة فقط</h1></div></main>

  return (
    <main className="pg">
      <div className="pg__card pg__card--wide" style={{ maxWidth: 1000 }}>
        <h1>{tab === 'messages' ? 'تواصل معنا' : 'الجهات'}</h1>
        <p className="pg__sub" style={{ marginBottom: 20 }}>{tab === 'messages' ? 'صندوق رسائل المواطنين والجهات' : 'حسابات الجهات المسجّلة وإدارتها'}</p>
        {error && <div className="err" onClick={() => setError('')}>{error}</div>}
        {flash && <div className="ok" onClick={() => setFlash('')}>{flash}</div>}

        {/* ================= الجهات ================= */}
        {tab === 'staff' && (
          <>
            <div className="ap-sub">
              {STAFF_TABS.map((t) => (
                <button key={t.key} className={staffTab === t.key ? 'on' : ''} onClick={() => setStaffTab(t.key)}>
                  {t.label}<b className={t.key === 'pending' && counts.pending ? 'hot' : ''}>{counts[t.key] || 0}</b>
                </button>
              ))}
            </div>
            <div className="ap-bar">
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الجهة أو الموبايل أو الإيميل..." aria-label="بحث" />
              <select value={agencyId} onChange={(e) => setAgencyId(e.target.value)} aria-label="الجهة">
                <option value="">كل الجهات</option>
                {agencies.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </div>
            {agencyId && <p className="meta" style={{ marginBottom: 10 }}><Link to="/admin" onClick={() => setAgencyId('')} style={{ color: 'var(--color1)', fontWeight: 800 }}>عرض كل الجهات</Link></p>}

            {shown.length === 0 && <p className="pg__sub">مفيش حسابات في القسم ده.</p>}
            {shown.map((s) => {
              const m = meta(s)
              const st = STATUS[s.account_status] || STATUS.pending
              const busy = busyId === s.id
              return (
                <div key={s.id} className="ap-acc">
                  {m ? <img className="ap-acc__img" src={m.img} alt="" style={m.flip ? { transform: 'scaleX(-1)' } : undefined} /> : <span className="ap-acc__img" />}
                  <div className="ap-acc__body">
                    <div className="dup__top">
                      <span>{s.agency_name || 'جهة غير محددة'}</span>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                    </div>
                    <p className="meta">النوع: {typeOf(s)} · المسؤول: <b>{s.full_name}</b></p>
                    <p className="meta"><span dir="ltr">{s.phone}</span>{s.email && <> · <span dir="ltr">{s.email}</span></>}</p>
                    <p className="meta">تاريخ التسجيل: {fmtDay(s.created_at)}</p>
                    <div className="ap-acts">
                      {s.account_status === 'pending' && (
                        <>
                          <button className="btn btn--sm" disabled={busy} onClick={() => runStatus(s, 'approve', 'تم قبول الحساب وتفعيله')}>قبول</button>
                          <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => setConfirm({ kind: 'reject', acc: s })}>رفض</button>
                        </>
                      )}
                      {s.account_status === 'rejected' && (
                        <button className="btn btn--sm" disabled={busy} onClick={() => runStatus(s, 'approve', 'تم قبول الحساب وتفعيله')}>قبول</button>
                      )}
                      {s.account_status === 'approved' && (
                        <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => setConfirm({ kind: 'suspend', acc: s })}>إيقاف مؤقت</button>
                      )}
                      {s.account_status === 'suspended' && (
                        <button className="btn btn--sm" disabled={busy} onClick={() => runStatus(s, 'reactivate', 'تمت إعادة تفعيل الحساب')}>إعادة تفعيل</button>
                      )}
                      <button className="btn btn--sm btn--ghost" disabled={busy} onClick={() => showDetails(s)}>التفاصيل</button>
                      <button className="btn btn--sm btn--ghost ap-del" disabled={busy} onClick={() => setConfirm({ kind: 'delete', acc: s })}>حذف</button>
                    </div>
                  </div>
                </div>
              )
            })}
          </>
        )}

        {/* ================= الرسائل ================= */}
        {tab === 'messages' && (
          <>
            <div className="ap-cats">
              {[
                ['citizen', 'رسائل المواطنين', 'user'],
                ['authority', 'رسائل الجهات', 'building'],
              ].map(([k, label, icon]) => {
                const c = summary[k] || { total: 0, unread: 0 }
                return (
                  <button key={k} type="button" className={`ap-cat${aud === k ? ' on' : ''}`} aria-pressed={aud === k}
                    onClick={() => { setAud(k); setOpenId(null); setConv(null); setMFilter('all') }}>
                    <span className="ap-cat__ic"><Icon name={icon} size={30} /></span>
                    <span className="ap-cat__t">
                      <b>{label}</b>
                      <small>{c.unread > 0 ? `${c.unread} غير مقروءة · ` : ''}{c.total} رسالة</small>
                    </span>
                    {c.unread > 0 && <span className="ap-cat__n">{c.unread}</span>}
                  </button>
                )
              })}
            </div>
            <div className="ap-filters" role="group" aria-label="تصفية الرسائل">
              {[['all', 'الكل'], ['unread', 'غير مقروء'], ['waiting', 'بانتظار الرد']].map(([k, l]) => (
                <button key={k} type="button" className={mFilter === k ? 'on' : ''} aria-pressed={mFilter === k} onClick={() => setMFilter(k)}>{l}</button>
              ))}
            </div>

            {shownMsgs.length === 0 && <p className="pg__sub">مفيش رسائل هنا.</p>}
            {shownMsgs.map((m) => (
              <div key={m.id} id={`ap-m-${m.id}`}>
                <div className={`dup inbox__row ap-msg${m.is_read ? '' : ' ap-msg--unread'}${openId === m.id ? ' on' : ''}`}
                  role="button" tabIndex={0} onClick={() => openConv(m.id)} onKeyDown={(e) => e.key === 'Enter' && openConv(m.id)}>
                  <div className="dup__top">
                    <span>{!m.is_read && <i className="ap-dot" />}{m.sender_name || 'بدون اسم'}
                      <span className={`ap-chip ${m.audience === 'authority' ? 'ap-chip--auth' : 'ap-chip--cit'}`}>
                        {m.audience === 'authority' ? `جهة${m.agency_name ? ` · ${m.agency_name}` : ''}` : (m.has_account ? 'مواطن' : 'مواطن (زائر)')}
                      </span>
                    </span>
                    <span style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      <span className={`badge ${m.is_read ? '' : 'badge--rejected'}`}>{m.is_read ? 'مقروءة' : 'غير مقروءة'}</span>
                      <span className={`badge ${m.replies_count > 0 ? 'badge--resolved' : 'badge--in_progress'}`}>{m.replies_count > 0 ? 'تم الرد' : 'بانتظار الرد'}</span>
                    </span>
                  </div>
                  <p className="meta">{TYPE_AR[m.type] || m.type}{m.subject ? ` — ${m.subject}` : ''} · {fmt(m.created_at)}</p>
                  <p style={{ margin: '4px 0 0', color: 'var(--ink)' }}>{m.message.length > 140 ? `${m.message.slice(0, 140)}...` : m.message}</p>
                  {!m.is_read && (
                    <button type="button" className="ap-link" onClick={(e) => { e.stopPropagation(); markRead(m.id) }}>تعليم كمقروءة</button>
                  )}
                </div>

                {openId === m.id && (
                  <div className="dup" style={{ background: '#fff' }}>
                    {!conv ? <p className="meta">جاري تحميل المحادثة...</p> : (
                      <>
                        <p className="meta">
                          <b>{conv.sender_name || 'بدون اسم'}</b> {conv.phone && <span dir="ltr">· {conv.phone}</span>} {conv.email && <span dir="ltr">· {conv.email}</span>}
                          {' '}· {conv.audience === 'authority' ? `حساب جهة${conv.agency_name ? ` (${conv.agency_name})` : ''}` : conv.has_account ? 'مواطن مسجّل' : 'زائر بدون حساب'}
                        </p>
                        <div className="cv">
                          {conv.thread.map((t) => (
                            <div key={t.id}>
                              <div className={`cv__b cv__b--cit${t.id === conv.id ? ' cv__b--cur' : ''}`}>
                                {t.subject && <b style={{ display: 'block' }}>{t.subject}</b>}{t.message}<small>{fmt(t.created_at)}</small>
                              </div>
                              {t.replies.map((r) => (
                                <div key={r.id} className="cv__b cv__b--adm">{r.body}<small>{r.admin_name || 'الإدارة'} · {fmt(r.created_at)}</small></div>
                              ))}
                            </div>
                          ))}
                        </div>
                        {!conv.has_account && <div className="cv__warn">صاحب الرسالة زائر بدون حساب: الرد هيتحفظ بس مش هيوصله إشعار، تواصل معاه على الموبايل أو الإيميل.</div>}
                        <div className="cv__reply">
                          <textarea value={reply} maxLength={3000} onChange={(e) => setReply(e.target.value)} placeholder="اكتب ردك هنا..." />
                          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 8 }}>
                            <button type="button" className="btn btn--sm" disabled={sending || reply.trim().length < 2} onClick={sendReply}>{sending ? 'جاري الإرسال...' : 'إرسال الرد'}</button>
                            {conv.status === 'new' && conv.replies_count === 0 && <button type="button" className="btn btn--sm btn--ghost" onClick={() => markDone(conv.id)}>تم التعامل معها بدون رد</button>}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                )}
              </div>
            ))}
          </>
        )}
      </div>

      {/* تأكيد: إيقاف / رفض / حذف */}
      {confirm && (
        <Modal title={CONFIRM[confirm.kind].title} sub={`${confirm.acc.agency_name || ''} — ${confirm.acc.full_name}`} onClose={() => setConfirm(null)} center>
          <p className="md__sub" style={{ marginBottom: 18 }}>{CONFIRM[confirm.kind].text}</p>
          <div className="md-btns">
            <button type="button" className="md-btn md-btn--red" onClick={doConfirm}>تأكيد {CONFIRM[confirm.kind].verb}</button>
            <button type="button" className="md-btn md-btn--line" onClick={() => setConfirm(null)}>إلغاء</button>
          </div>
        </Modal>
      )}

      {/* تفاصيل الحساب */}
      {details && (
        <Modal title="تفاصيل حساب الجهة" sub={details.acc.agency_name || ''} onClose={() => setDetails(null)} wide>
          {!details.data ? <p className="md__sub">جاري التحميل...</p> : (() => {
            const d = details.data
            const st = STATUS[d.account_status] || STATUS.pending
            return (
              <>
                <div className="ap-dl">
                  <div><span>اسم الجهة</span><b>{d.agency_name || '—'}</b></div>
                  <div><span>نوع الجهة</span><b>{typeOf(d)}</b></div>
                  <div><span>المسؤول عن الحساب</span><b>{d.full_name}</b></div>
                  <div><span>حالة الحساب</span><b>{st.label}</b></div>
                  <div><span>رقم الموبايل</span><b dir="ltr">{d.phone}</b></div>
                  <div><span>البريد الإلكتروني</span><b>{d.email || '—'}</b></div>
                  <div><span>كود الجهة</span><b dir="ltr">{d.agency_code || '—'}</b></div>
                  <div><span>الخط الساخن</span><b dir="ltr">{d.hotline || '—'}</b></div>
                  <div><span>تاريخ التسجيل</span><b>{fmt(d.created_at)}</b></div>
                  <div><span>آخر تغيير للحالة</span><b>{d.status_changed_at ? `${fmt(d.status_changed_at)}${d.status_changed_by_name ? ` · ${d.status_changed_by_name}` : ''}` : '—'}</b></div>
                  <div><span>إجمالي بلاغات الجهة</span><b>{d.agency_reports}</b></div>
                  <div><span>تحديثات حالة نفّذها الحساب</span><b>{d.handled_updates}</b></div>
                  <div className="full"><span>رسائل أرسلها الحساب للإدارة</span><b>{d.messages_count}</b></div>
                </div>
                <button type="button" className="md-btn md-btn--line" style={{ width: '100%' }} onClick={() => setDetails(null)}>إغلاق</button>
              </>
            )
          })()}
        </Modal>
      )}
    </main>
  )
}
