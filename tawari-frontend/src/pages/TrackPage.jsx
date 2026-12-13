import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom'
import { api, STATUS_AR, PRIORITY_AR } from '../api'
import { useAuth } from '../auth'
import AuthImage from '../components/AuthImage'
import FeedbackBox from '../components/FeedbackBox'
import Icon from '../components/Icons'
import { LoadingModal } from '../components/Modal'
import './Staff.css'
import './Pages.css'
import './ReportFlow.css'

const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (s) => { const d = new Date(s); return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}` }
const fmtTime = (s) => new Date(s).toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })

const STEPS = [
  { key: 'received', label: 'تم استلام البلاغ' },
  { key: 'under_review', label: 'قيد المراجعة', now: 'الجهة المختصة تراجع بلاغك الآن' },
  { key: 'in_progress', label: 'جارٍ المعالجة', now: 'الفريق بيتعامل مع البلاغ الآن' },
  { key: 'resolved', label: 'تم الحل' },
]
const SPECIAL = { rejected: '#b3202b', merged: '#3d5577', reopened: '#8a5a00', closed: '#14683b' }

function Timeline({ report }) {
  const last = {}
  report.history?.forEach((h) => { last[h.status] = h })
  const cur = STEPS.findIndex((s) => s.key === report.status)
  return (
    <ol className="trk-tl">
      {STEPS.map((s, i) => {
        const h = last[s.key]
        const isNow = i === cur
        const isDone = report.status === 'closed' || (cur >= 0 ? i < cur : Boolean(h))
        const sub = isNow ? (s.now || (h && `${fmtDate(h.created_at)} — ${fmtTime(h.created_at)}`))
          : isDone ? (h ? `${fmtDate(h.created_at)} — ${fmtTime(h.created_at)}` : 'تم') : 'في الانتظار'
        return (
          <li key={s.key} className={isNow ? 'now' : isDone ? 'done' : ''}>
            <i>{isDone && <Icon name="check" size={14} />}</i>
            <div><strong>{s.label}</strong><small>{sub}</small></div>
          </li>
        )
      })}
    </ol>
  )
}

export default function TrackPage() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const [params, setParams] = useSearchParams()
  const [code, setCode] = useState(params.get('code') || '')
  const [report, setReport] = useState(null)
  const [mine, setMine] = useState([])
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)

  const lookup = useCallback(async (c) => {
    const clean = c.trim().toUpperCase()
    if (!clean) return
    setBusy(true)
    setError(null)
    setReport(null)
    try {
      setReport(await api(`/reports/track/${encodeURIComponent(clean)}`))
    } catch (e) {
      setError({ text: e.message, notFound: e.status === 404 })
    } finally {
      setBusy(false)
    }
  }, [])

  useEffect(() => {
    if (!user) return
    api('/reports/mine').then(setMine).catch(() => {})
    const c = params.get('code')
    if (c) lookup(c)
  }, [user]) // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <main className="rf" />
  if (!user) return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />

  const open = (c) => { setCode(c); setParams({ code: c }); lookup(c) }
  const go = (e) => { e.preventDefault(); if (code.trim()) open(code.trim().toUpperCase()) }
  const retry = () => { setError(null); setCode(''); setParams({}); inputRef.current?.focus() }

  return (
    <main className="rf">
      {busy && <LoadingModal title="جاري البحث عن البلاغ..." sub="برجاء الانتظار لحظات" />}
      <div className="rf__wrap">
        <div className="trk-head">
          <div className="trk-head__t">
            <h1>متابعة البلاغ</h1>
            <span className="trk-head__ic"><Icon name="doc" size={62} /><Icon name="search" size={40} color="var(--color1)" stroke={2.6} /></span>
          </div>
          <p>يمكنك متابعة حالة البلاغ من خلال رقم البلاغ</p>
        </div>

        <form className="trk-search" onSubmit={go}>
          <button className="rf-btn" disabled={busy}>{busy ? '...' : 'بحث'}</button>
          <div className="trk-search__in">
            <input ref={inputRef} value={code} onChange={(e) => setCode(e.target.value)} dir="ltr" placeholder="EM-2026-00001" aria-label="رقم البلاغ" />
            <Icon name="search" size={30} />
          </div>
        </form>

        {mine.length > 0 && (
          <div className="trk-chips">
            <span>بلاغاتي:</span>
            {mine.map((m) => (
              <button key={m.id} type="button" className={report?.tracking_code === m.tracking_code ? 'on' : ''} onClick={() => open(m.tracking_code)}>
                <span dir="ltr">{m.tracking_code}</span> · {STATUS_AR[m.status] || m.status}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="rf__panel trk-empty">
            <span className="trk-empty__ic">!</span>
            <h2>{error.notFound ? 'لم يتم العثور على البلاغ' : 'تعذر عرض البلاغ'}</h2>
            <p>{error.notFound ? 'تأكد من رقم البلاغ وحاول مرة أخرى، أو تواصل معنا ونساعدك في الوصول إليه.' : error.text}</p>
            <div className="rf__actions rf__actions--center">
              <button type="button" className="rf-btn rf-btn--sm" onClick={retry}>حاول مرة أخرى</button>
              <Link to="/contact" className="rf-btn rf-btn--sm rf-btn--line">تواصل معنا</Link>
            </div>
          </div>
        )}

        {!report && !error && mine.length === 0 && !busy && (
          <div className="rf__panel trk-empty">
            <h2>لسه ما بعتش أي بلاغ</h2>
            <p>لما تبعت بلاغ هتلاقي كوده هنا وتقدر تتابعه.</p>
            <div className="rf__actions rf__actions--center"><Link to="/services" className="rf-btn rf-btn--sm">ابعت بلاغ</Link></div>
          </div>
        )}

        {report && (
          <div className="rf__panel trk-card">
            <div className="trk-card__t">
              <Icon name="doc" size={30} color="var(--color1)" />
              <h2>تفاصيل البلاغ</h2>
              <span className="trk-card__meta">
                الجهة: {report.agency_name_ar} · عدد المبلّغين: {report.reporters_count}
                {report.priority_level && ` · الأولوية: ${PRIORITY_AR[report.priority_level] || report.priority_level}`}
              </span>
            </div>
            <div className="trk-meta">
              <div><b><Icon name="hash" size={24} color="var(--color1)" /> رقم البلاغ</b><span dir="ltr">{report.tracking_code}</span></div>
              <div><b><Icon name="warn" size={24} color="var(--color1)" /> نوع المشكلة</b><span>{report.subtypes?.length ? report.subtypes.join('، ') : 'غير محدد'}</span></div>
              <div><b><Icon name="pin" size={24} color="var(--color1)" /> الموقع الجغرافي</b><span>{report.address_text || `${Number(report.latitude).toFixed(4)}, ${Number(report.longitude).toFixed(4)}`}</span></div>
              <div><b><Icon name="calendar" size={24} color="var(--color1)" /> تاريخ الاستلام</b><span>{fmtDate(report.created_at)}</span></div>
              <div><b><Icon name="clock" size={24} color="var(--color1)" /> وقت الاستلام</b><span>{fmtTime(report.created_at)}</span></div>
            </div>
            {report.description && <p className="trk-desc">الوصف: {report.description}</p>}

            <div className="trk-status">
              <div>
                <div className="trk-card__t"><Icon name="refresh" size={30} color="var(--color1)" /><h2>حالة البلاغ الحالية</h2></div>
                {SPECIAL[report.status] && (
                  <div className="trk-special" style={{ background: SPECIAL[report.status] }}>
                    الحالة الآن: {STATUS_AR[report.status]}
                    {report.history?.at(-1)?.notes && <small>{report.history.at(-1).notes}</small>}
                  </div>
                )}
                <Timeline report={report} />
                {report.has_resolution_photo && ['resolved', 'closed'].includes(report.status) && (
                  <div style={{ margin: '12px 0' }}>
                    <p className="meta" style={{ marginBottom: 6 }}>صورة من الجهة بعد معالجة البلاغ:</p>
                    <AuthImage reportId={report.id} kind="resolution" />
                  </div>
                )}
                <div className="trk-fb"><FeedbackBox report={report} onChanged={() => lookup(report.tracking_code)} /></div>
              </div>
              <div className="trk-ill">
                <span className="trk-ill__c"><Icon name="doc" size={86} color="#e9eef6" stroke={1.6} /><Icon name="search" size={52} color="var(--color1)" stroke={2.8} /></span>
                <strong>تابع حالة بلاغك بسهولة</strong>
                <p>حتى نضمن لك أفضل خدمة</p>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  )
}
