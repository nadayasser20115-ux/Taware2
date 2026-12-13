import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { api } from '../api'
import { EGYPT_OUT_MSG, isInEgypt } from '../egypt'
import { HAZARD_AR, PRIMARY_TYPES, STAGES, YES_NO_AR, readLastSos, saveLastSos } from '../sosRules'
import Icon from '../components/Icons'
import './ReportFlow.css'
import './Sos.css'

const fmt = (d) => (d ? new Date(d).toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }) : '')
const RANK = Object.fromEntries(STAGES.map((s, i) => [s.id, i]))
const POLL_MS = 10000

function Timeline({ a }) {
  if (a.stage === 'rejected') {
    return <div className="sag__now bad" style={{ display: 'inline-block', marginTop: 10 }}>الجهة لم تتمكن من التعامل مع البلاغ، تواصل مع الدعم أو الرقم المباشر</div>
  }
  const now = RANK[a.stage]
  const at = { sent: a.sent_at, acknowledged: a.acknowledged_at, arrived: a.arrived_at, done: a.done_at }
  return (
    <ol className="stl">
      {STAGES.map((s, i) => (
        <li key={s.id} className={i < now || (i === now && s.id === 'done') ? 'done' : i === now ? 'now' : ''}>
          <i>{i < now || (i === now && s.id === 'done') ? <Icon name="check" size={14} stroke={3.5} /> : i + 1}</i>
          <span>{s.label}{at[s.id] && i <= now && <small>{fmt(at[s.id])}</small>}</span>
        </li>
      ))}
    </ol>
  )
}

export default function SosTrackPage() {
  const location = useLocation()
  const initial = location.state?.code ? location.state : readLastSos()
  const [code, setCode] = useState(initial?.code || '')
  const [phone, setPhone] = useState(initial?.phone || '')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [details, setDetails] = useState(false)
  const [locMsg, setLocMsg] = useState(null)
  const key = useRef(null) // الكود/الموبايل اللي اتفتح بيهم (للتحديث التلقائي)

  const load = useCallback(async (c, p, quiet) => {
    if (!quiet) { setBusy(true); setError('') }
    try {
      const d = await api('/sos/track', { method: 'POST', body: { code: c.trim(), phone: p.trim() } })
      key.current = { code: c.trim(), phone: p.trim() }
      setData(d)
      saveLastSos({ code: d.incident.ref_code, phone: p.trim() })
    } catch (e) {
      if (!quiet) { setData(null); setError(e.message) }
    } finally {
      if (!quiet) setBusy(false)
    }
  }, [])

  // لو جاي من صفحة النجاح (أو في آخر SOS محفوظ على الجهاز) نفتح لوحده
  useEffect(() => {
    if (initial?.code && initial?.phone) load(initial.code, initial.phone)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // تحديث تلقائي كل 10 ثواني
  useEffect(() => {
    if (!data) return undefined
    const t = setInterval(() => {
      if (document.visibilityState === 'visible' && key.current) load(key.current.code, key.current.phone, true)
    }, POLL_MS)
    return () => clearInterval(t)
  }, [data, load])

  const search = (e) => { e.preventDefault(); load(code, phone) }

  const updateLocation = () => {
    setLocMsg(null)
    if (!navigator.geolocation) { setLocMsg({ err: true, text: 'المتصفح مش بيدعم تحديد الموقع' }); return }
    setLocMsg({ text: 'جاري تحديد موقعك...' })
    navigator.geolocation.getCurrentPosition(
      async (p) => {
        const { latitude, longitude } = p.coords
        if (!isInEgypt(latitude, longitude)) { setLocMsg({ err: true, text: EGYPT_OUT_MSG }); return }
        try {
          const d = await api('/sos/location', {
            method: 'POST',
            body: { code: key.current.code, phone: key.current.phone, latitude, longitude },
          })
          setData(d)
          setLocMsg({ text: 'تم تحديث موقعك عند كل الجهات' })
        } catch (e) { setLocMsg({ err: true, text: e.message }) }
      },
      () => setLocMsg({ err: true, text: 'ما قدرناش نحدد موقعك، اسمح للمتصفح بالوصول للموقع' }),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }

  const inc = data?.incident
  const typeAr = PRIMARY_TYPES.find((t) => t.id === inc?.primary_type)?.title

  return (
    <main className="rf">
      <div className="rf__wrap" style={{ maxWidth: 900 }}>
        <div className="rf__head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 18 }}>
          <span className="rf__headIcon"><Icon name="search" size={34} color="#fff" /></span>
          <div>
            <h1 style={{ fontSize: 32 }}>متابعة بلاغ SOS</h1>
            <p style={{ fontSize: 16 }}>تابع كل الجهات اللي اتبلّغت في صفحة واحدة، من غير حساب</p>
          </div>
        </div>

        <form className="rf-box sos-trk" onSubmit={search}>
          <input className="rf-in" dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="كود البلاغ مثال: SOS-2026-00001" required />
          <input className="rf-in" dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="رقم الموبايل اللي سجّلت بيه البلاغ" />
          <button className="rf-btn" disabled={busy}>{busy ? 'لحظة...' : 'متابعة'}</button>
          <p className="sos-hint">لو داخل بحسابك، كود البلاغ كفاية من غير رقم الموبايل.</p>
        </form>
        {error && <div className="rf__err">{error}</div>}

        {data && (
          <>
            <div className="rf-box">
              <div className="rf-box__t">
                <span className="rf-box__ic"><Icon name="doc" size={22} /></span>
                <h3>بلاغ <span dir="ltr">{inc.ref_code}</span> <small>{fmt(inc.created_at)}</small></h3>
              </div>
              <div className="sos-actions">
                <button type="button" className="rf-btn rf-btn--line" onClick={() => setDetails((v) => !v)}>
                  {details ? 'إخفاء تفاصيل البلاغ' : 'عرض تفاصيل البلاغ'}
                </button>
                <button type="button" className="rf-btn rf-btn--line" onClick={updateLocation}><Icon name="locate" size={18} /> تحديث الموقع</button>
                <Link to="/support" className="rf-btn rf-btn--line">التواصل مع الدعم</Link>
              </div>
              {locMsg && <div className={locMsg.err ? 'rf__err' : 'sos-loc ok'}>{locMsg.text}</div>}
              {details && (
                <div className="sos-sum">
                  <div><Icon name="warn" size={30} color="var(--color1)" /><span><small>نوع الحالة</small><strong>{typeAr || '—'}</strong></span></div>
                  {(inc.answers?.injured || inc.answers?.fire || inc.answers?.hazards?.length > 0) && (
                    <div><Icon name="info" size={30} /><span><small>الإجابات</small>
                      <strong style={{ fontSize: 15 }}>
                        {inc.answers.injured && <>مصابون: {YES_NO_AR[inc.answers.injured]} · </>}
                        {inc.answers.fire && <>حريق/دخان: {YES_NO_AR[inc.answers.fire]} · </>}
                        {inc.answers.hazards?.length > 0 && <>أخطار: {inc.answers.hazards.map((h) => HAZARD_AR[h]).join('، ')}</>}
                      </strong></span></div>
                  )}
                  <div><Icon name="pin" size={30} /><span><small>الموقع{inc.location_updated_at ? ` (اتحدّث ${fmt(inc.location_updated_at)})` : ''}</small>
                    <strong>{inc.address_text || `${inc.latitude}, ${inc.longitude}`}</strong>
                    <a href={`https://www.google.com/maps?q=${inc.latitude},${inc.longitude}`} target="_blank" rel="noreferrer" style={{ color: 'var(--color1)', fontWeight: 800, fontSize: 14 }}>فتح على الخريطة</a></span></div>
                  <div><Icon name="phone" size={30} /><span><small>رقم الموبايل</small><strong dir="ltr">{inc.phone}</strong></span></div>
                </div>
              )}
            </div>

            <div style={{ marginBottom: 8 }}><b style={{ fontSize: 20 }}>حالة كل جهة</b> <small style={{ color: 'var(--sub)' }}>(بتتحدّث تلقائيًا)</small></div>
            {data.agencies.map((a) => (
              <div key={a.agency_id} className="sag">
                <div className="sag__h">
                  <b>{a.agency_name}</b>
                  <span className={`sag__now${a.stage === 'done' ? ' ok' : a.stage === 'rejected' ? ' bad' : ''}`}>
                    {a.stage === 'rejected' ? 'تعذّر التعامل' : STAGES.find((s) => s.id === a.stage)?.label}
                  </span>
                </div>
                <Timeline a={a} />
              </div>
            ))}
            <p className="sos-hint">"تم تأكيد استلام البلاغ" بتظهر بس لما موظف في الجهة يفتح البلاغ فعلاً.</p>
          </>
        )}
      </div>
    </main>
  )
}
