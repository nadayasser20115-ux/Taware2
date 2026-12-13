import { useCallback, useEffect, useState } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import AuthImage from '../components/AuthImage'
import { api, uploadResolutionImage, STATUS_AR, PRIORITY_AR, TRANSITIONS } from '../api'
import { shrinkImage, fileToDataUrl } from '../shrinkImage'
import { useAuth } from '../auth'
import './Pages.css'
import './Staff.css'
import './StaffDashboard.css'

const FILTERS = [
  { key: '', label: 'المفتوحة' },
  { key: 'received', label: 'جديدة' },
  { key: 'under_review', label: 'قيد المراجعة' },
  { key: 'in_progress', label: 'جاري التعامل' },
  { key: 'resolved', label: 'تم الحل' },
  { key: 'rejected', label: 'مرفوضة' },
]
const fmt = (d) => new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' })

export default function StaffReportsPage() {
  const { user, agency, loading } = useAuth()
  const [params] = useSearchParams()
  const [filter, setFilter] = useState('')
  const [list, setList] = useState([])
  const [sel, setSel] = useState(null)
  const [detail, setDetail] = useState(null)
  const [notes, setNotes] = useState('')
  const [reason, setReason] = useState('')
  const [masterId, setMasterId] = useState('')
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setList(await api(`/staff/reports${filter ? `?status=${filter}` : ''}`))
    } catch (e) {
      setMsg({ err: true, text: e.message })
    }
  }, [filter])

  const open = useCallback(async (id) => {
    setSel(id)
    setNotes('')
    setReason('')
    setMasterId('')
    try {
      setDetail(await api(`/staff/reports/${id}`))
    } catch (e) {
      setMsg({ err: true, text: e.message })
    }
  }, [])

  useEffect(() => {
    if (user?.role === 'agency_staff') load()
  }, [user, load])

  const openId = params.get('open')
  useEffect(() => {
    if (openId && user?.role === 'agency_staff') open(openId)
  }, [openId, user, open])

  if (loading) return <main className="pg" />
  if (!user) return <Navigate to="/login" state={{ from: '/staff' }} replace />
  if (user.role !== 'agency_staff') {
    return (
      <main className="pg">
        <div className="pg__card"><h1>للموظفين فقط</h1><p className="pg__sub">الصفحة دي متاحة لحسابات الجهات بعد تفعيلها.</p></div>
      </main>
    )
  }

  const act = async (fn, okText) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg({ text: okText })
      await load()
      if (sel) await open(sel)
    } catch (e) {
      setMsg({ err: true, text: e.data?.allowed ? `${e.message} (المسموح: ${e.data.allowed.map((s) => STATUS_AR[s]).join('، ')})` : e.message })
    } finally {
      setBusy(false)
    }
  }

  const changeStatus = (status) =>
    act(
      () => api(`/staff/reports/${sel}/status`, { method: 'PATCH', body: { status, notes, rejection_reason: reason } }),
      'تم تغيير الحالة',
    )
  const arrived = () =>
    act(() => api(`/staff/reports/${sel}/arrived`, { method: 'POST' }), 'تم تسجيل وصول الجهة للموقع، والمواطن هيشوفها في المتابعة')
  const uploadProof = (file) => {
    if (!file) return
    act(
      async () => uploadResolutionImage(sel, await shrinkImage(await fileToDataUrl(file))),
      'تم رفع صورة إثبات الحل',
    )
  }
  const merge = () =>
    act(() => api(`/staff/reports/${sel}/merge`, { method: 'POST', body: { master_id: masterId } }), 'تم دمج البلاغ')

  const next = detail ? TRANSITIONS[detail.status] || [] : []
  const mergeable = list.filter((r) => r.id !== sel && !['resolved', 'rejected', 'closed', 'merged'].includes(r.status))

  return (
    <main className="pg pg--dash">
      <div className="staff">
        <section className="staff__list">
          <h1 style={{ textAlign: 'start', fontSize: 30 }}>{agency ? `بلاغات ${agency.name_ar}` : 'البلاغات'}</h1>
          <div className="staff__filters">
            {FILTERS.map((f) => (
              <button key={f.key} className={filter === f.key ? 'on' : ''} onClick={() => { setFilter(f.key); setSel(null); setDetail(null) }}>
                {f.label}
              </button>
            ))}
          </div>
          {list.length === 0 && <p className="staff__empty">مفيش بلاغات هنا.</p>}
          {list.map((r) => (
            <button key={r.id} className={`staff__row${sel === r.id ? ' on' : ''}`} onClick={() => open(r.id)}>
              <div className="staff__top">
                <span dir="ltr">{r.tracking_code}</span>
                <span>
                  {r.is_sos && <span className="badge badge--rejected" style={{ marginInlineEnd: 6 }}>SOS</span>}
                  <span className={`badge pr--${r.priority_level}`}>{PRIORITY_AR[r.priority_level] || r.priority_level}</span>
                </span>
              </div>
              <div className="staff__sub">
                <span>{r.subtypes?.join('، ') || r.description || 'بدون وصف'}</span>
                <span className={`badge badge--${r.status}`}>{STATUS_AR[r.status] || r.status}</span>
              </div>
              <small>المبلّغين: {r.reporters_count} · {fmt(r.created_at)}</small>
            </button>
          ))}
        </section>

        <section className="staff__detail">
          {!detail && <p className="staff__empty">اختار بلاغ من القايمة.</p>}
          {detail && (
            <>
              <div className="dup__top">
                <span dir="ltr" style={{ fontSize: 24 }}>{detail.tracking_code}</span>
                <span className={`badge badge--${detail.status}`}>{STATUS_AR[detail.status] || detail.status}</span>
              </div>
              <p className="meta">الأولوية: {PRIORITY_AR[detail.priority_level]} ({Math.round(detail.priority_score)}) · المبلّغين: {detail.reporters_count}</p>
              {detail.subtypes?.length > 0 && <p className="meta">نوع المشكلة: {detail.subtypes.join('، ')}</p>}
              {detail.description && <p className="meta">الوصف: {detail.description}</p>}
              {detail.address_text && <p className="meta">العنوان: {detail.address_text}</p>}
              <p className="meta">
                الموقع:{' '}
                <a href={`https://www.google.com/maps?q=${detail.latitude},${detail.longitude}`} target="_blank" rel="noreferrer" style={{ color: 'var(--color1)', fontWeight: 800 }}>
                  فتح على الخريطة
                </a>
              </p>
              {detail.has_image && (
                <div style={{ margin: '10px 0' }}>
                  <p className="meta" style={{ marginBottom: 6 }}>صورة من المبلّغ:</p>
                  <AuthImage reportId={detail.id} />
                </div>
              )}
              {detail.reporter_name && <p className="meta">المبلّغ: {detail.reporter_name} {detail.reporter_phone && <span dir="ltr">({detail.reporter_phone})</span>}</p>}
              {detail.sos && (
                <div className="staff__box" style={{ borderColor: 'var(--color1)' }}>
                  <h3>بلاغ SOS مشترك بين أكتر من جهة <span dir="ltr">({detail.sos.ref_code})</span></h3>
                  {detail.sos.others?.length > 0
                    ? <p className="meta">اتبلّغ معاك: {detail.sos.others.map((o) => `${o.agency}${o.arrived ? ' (وصلت)' : ''}`).join('، ')}</p>
                    : <p className="meta">جهتك هي الوحيدة المبلَّغة في الحادثة دي.</p>}
                </div>
              )}
              {detail.is_sos && !['resolved', 'rejected', 'closed', 'merged'].includes(detail.status) && (
                detail.arrived_at
                  ? <p className="meta" style={{ color: '#14683b', fontWeight: 800 }}>وصلت الجهة للموقع: {fmt(detail.arrived_at)}</p>
                  : <button type="button" className="btn btn--sm" style={{ margin: '8px 0' }} disabled={busy} onClick={arrived}>وصلنا إلى الموقع</button>
              )}
              {detail.merged_reports?.length > 0 && (
                <p className="meta">بلاغات مدموجة: {detail.merged_reports.map((m) => m.tracking_code).join('، ')}</p>
              )}

              {msg && <div className={msg.err ? 'err' : 'ok'} style={{ marginTop: 12 }}>{msg.text}</div>}

              {next.length > 0 && (
                <div className="staff__box">
                  <h3>تغيير الحالة</h3>
                  {(next.includes('resolved') || detail.has_resolution_photo) && (
                    <div style={{ margin: '8px 0' }}>
                      {detail.has_resolution_photo && (
                        <>
                          <p className="meta" style={{ marginBottom: 6 }}>صورة إثبات الحل:</p>
                          <AuthImage reportId={detail.id} kind="resolution" />
                        </>
                      )}
                      <label className="fld">
                        <span>{detail.has_resolution_photo ? 'استبدال صورة إثبات الحل' : 'صورة إثبات الحل (بعد المعالجة)'}</span>
                        <input type="file" accept="image/jpeg,image/png" disabled={busy} onChange={(e) => { uploadProof(e.target.files?.[0]); e.target.value = '' }} />
                      </label>
                    </div>
                  )}
                  <label className="fld"><span>ملاحظات (اختياري)</span><input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
                  {next.includes('rejected') && (
                    <label className="fld"><span>سبب الرفض (مطلوب عند الرفض)</span><input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
                  )}
                  <div className="staff__acts">
                    {next.map((s) => (
                      <button key={s} className={`btn btn--sm${s === 'rejected' ? ' btn--ghost' : ''}`} disabled={busy} onClick={() => changeStatus(s)}>
                        {STATUS_AR[s]}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {!['resolved', 'rejected', 'closed', 'merged'].includes(detail.status) && mergeable.length > 0 && (
                <div className="staff__box">
                  <h3>دمج في بلاغ رئيسي</h3>
                  <label className="fld">
                    <select value={masterId} onChange={(e) => setMasterId(e.target.value)}>
                      <option value="">اختار البلاغ الرئيسي</option>
                      {mergeable.map((m) => <option key={m.id} value={m.id}>{m.tracking_code}</option>)}
                    </select>
                  </label>
                  <button className="btn btn--sm" disabled={busy || !masterId} onClick={merge}>دمج</button>
                </div>
              )}

              <h3 style={{ marginTop: 20 }}>سجل الحالة</h3>
              <ul className="tl">
                {detail.history?.map((h, i) => (
                  <li key={i}>
                    <strong>{STATUS_AR[h.status] || h.status}</strong>
                    <small>{fmt(h.created_at)}{h.changed_by_name ? ` · ${h.changed_by_name}` : ''}</small>
                    {h.notes && <span className="meta">{h.notes}</span>}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </main>
  )
}
