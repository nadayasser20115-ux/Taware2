import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { AGENCY_META, metaForAgency } from '../agencyMeta'
import { EGYPT_OUT_MSG, isInEgypt } from '../egypt'
import { enqueue } from '../offlineQueue'
import { HAZARDS, HAZARD_AR, PRIMARY_TYPES, STAGES, YES_NO, YES_NO_AR, dispatchKeys, saveLastSos } from '../sosRules'
import Icon from '../components/Icons'
import QueuedDone from '../components/QueuedDone'
import { LoadingModal } from '../components/Modal'
import './ReportFlow.css'
import './Sos.css'

const META = Object.fromEntries(AGENCY_META.map((m) => [m.key, m]))
const EGYPT_BBOX = '24.7,21.9,37.0,31.8'
const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`
const fmtTime = (d) => d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })

// رقم موبايل مصري: 01[0/1/2/5] + 8 أرقام (بنقبل +20 و0020 ومسافات)
function normalizePhone(v) {
  let d = String(v || '').replace(/\D/g, '')
  if (d.startsWith('0020')) d = `0${d.slice(4)}`
  else if (d.startsWith('20') && d.length === 12) d = `0${d.slice(2)}`
  return /^01[0125]\d{8}$/.test(d) ? d : null
}
const toLocal = (p) => (p ? String(p).replace(/^\+20/, '0') : '')

function Steps({ now }) {
  const items = ['نوع الحالة والأسئلة', 'الموقع والموبايل', 'مراجعة وإرسال']
  return (
    <div className="rf-steps">
      {items.map((t, i) => (
        <span key={t} style={{ display: 'contents' }}>
          {i > 0 && <b />}
          <span className={i < now ? 'done' : i === now ? 'now' : ''}>
            <i>{i < now ? <Icon name="check" size={16} /> : i + 1}</i>
            {t}
          </span>
        </span>
      ))}
    </div>
  )
}

function Question({ title, value, onChange }) {
  return (
    <div className="sos-q">
      <h4>{title}</h4>
      <div className="sos-seg">
        {YES_NO.map((o) => (
          <button key={o.id} type="button" className={value === o.id ? 'on' : ''} aria-pressed={value === o.id}
            onClick={() => onChange(value === o.id ? null : o.id)}>
            {o.label}
          </button>
        ))}
      </div>
    </div>
  )
}

export default function SosPage() {
  const { user, loading } = useAuth()
  const [step, setStep] = useState('type') // type | where | review
  const [agencies, setAgencies] = useState(null)
  const [type, setType] = useState(null)
  const [injured, setInjured] = useState(null)
  const [fire, setFire] = useState(null)
  const [hazards, setHazards] = useState([])
  const [phone, setPhone] = useState('')
  const [lat, setLat] = useState('')
  const [lng, setLng] = useState('')
  const [address, setAddress] = useState('')
  const [locState, setLocState] = useState('idle') // idle | asking | ok | failed
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const idem = useRef(crypto.randomUUID())
  const phoneTouched = useRef(false)
  const locAsked = useRef(false)

  useEffect(() => { window.scrollTo(0, 0) }, [step, done])
  useEffect(() => { api('/agencies').then(setAgencies).catch((e) => { setAgencies([]); setError(e.message) }) }, [])
  useEffect(() => { if (user && !phoneTouched.current) setPhone(toLocal(user.phone)) }, [user])

  const locate = () => {
    setError('')
    if (!navigator.geolocation) { setLocState('failed'); return }
    setLocState('asking')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!isInEgypt(p.coords.latitude, p.coords.longitude)) {
          setLat(''); setLng(''); setLocState('failed'); setError(EGYPT_OUT_MSG); return
        }
        setLat(p.coords.latitude.toFixed(6)); setLng(p.coords.longitude.toFixed(6)); setLocState('ok')
      },
      () => setLocState('failed'),
      { enableHighAccuracy: true, timeout: 15000 },
    )
  }
  // طلب الموقع تلقائيًا أول ما نوصل لصفحة الموقع (مش قبلها)
  useEffect(() => {
    if (step === 'where' && !locAsked.current) { locAsked.current = true; locate() }
  }, [step]) // eslint-disable-line react-hooks/exhaustive-deps

  const toggleHazard = (id) => setHazards((cur) => {
    if (id === 'none' || id === 'unknown') return cur.includes(id) ? [] : [id] // الاتنين مستقلين عن أي اختيار تاني
    const base = cur.filter((h) => h !== 'none' && h !== 'unknown')
    return base.includes(id) ? base.filter((h) => h !== id) : [...base, id]
  })

  const agencyFor = (key) => (agencies || []).find((a) => metaForAgency(a)?.key === key) || null
  const selected = PRIMARY_TYPES.find((t) => t.id === type) || null
  const preview = useMemo(() => {
    if (!type) return []
    return dispatchKeys({ primary: type, injured, fire, hazards }).map(agencyFor).filter(Boolean)
  }, [type, injured, fire, hazards, agencies]) // eslint-disable-line react-hooks/exhaustive-deps

  const hasLoc = lat !== '' && lng !== '' && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))
  const locInEgypt = hasLoc && isInEgypt(Number(lat), Number(lng))
  const cleanPhone = normalizePhone(phone)

  const checkType = () => {
    if (!selected) return 'اختار نوع الحالة: إسعاف أو مطافي أو شرطة'
    if (!agencyFor(selected.key)) return 'الجهة دي غير متاحة حاليًا، اتصل بالرقم المباشر'
    return ''
  }
  const checkWhere = () => {
    if (!cleanPhone) return 'اكتب رقم موبايل مصري صحيح (مثال: 01012345678)'
    if (!hasLoc) return 'حدد موقع الحادث: اضغط "استخدم موقعي الحالي" أو اكتب الإحداثيات'
    if (!locInEgypt) return EGYPT_OUT_MSG
    return ''
  }
  const goWhere = () => { const v = checkType(); setError(v); if (!v) setStep('where') }
  const goReview = () => { const v = checkType() || checkWhere(); setError(v); if (!v) setStep('review') }

  const submit = async () => {
    const v = checkType() || checkWhere()
    if (v) { setError(v); setStep(checkType() ? 'type' : 'where'); return }
    setBusy(true)
    setError('')
    const payload = {
      primary: type, injured, fire, hazards, phone: cleanPhone,
      latitude: Number(lat), longitude: Number(lng), address_text: address.trim() || undefined,
      idempotency_key: idem.current,
    }
    // مفيش نت: البلاغ بيتحفظ على الجهاز وبيتبعت أول ما النت يرجع (ولازم نوضّح إنه لسه ما وصلش)
    const saveOffline = async () => {
      await enqueue({ id: idem.current, kind: 'sos', path: '/sos', body: payload, photo: null, userId: user?.id || null })
      setDone({ queued: true })
    }
    try {
      if (!navigator.onLine) { await saveOffline(); return }
      const data = await api('/sos', { method: 'POST', body: payload })
      saveLastSos({ code: data.incident.ref_code, phone: cleanPhone })
      setDone({
        code: data.incident.ref_code, at: new Date(data.incident.created_at || Date.now()),
        typeAr: selected.title, phone: cleanPhone, where: address.trim() || `${lat}, ${lng}`,
        agencies: data.agencies,
      })
    } catch (e) {
      if (e.network) {
        try { await saveOffline(); return } catch { /* التخزين المحلي مش متاح */ }
      }
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <main className="rf" />
  const err = error && <div className="rf__err">{error}</div>

  // ===== تم الإرسال =====
  if (done?.queued) return <QueuedDone isSos />
  if (done) {
    return (
      <main className="rf">
        <div className="rf__wrap rf__panel rf-done">
          <div className="rf-emblem"><div><Icon name="check" size={92} color="#fff" stroke={2.6} /></div></div>
          <h1>تم إرسال بلاغ SOS بنجاح</h1>
          <p>البلاغ اتبعت لـ {done.agencies.length} {done.agencies.length > 1 ? 'جهات' : 'جهة'} في نفس اللحظة</p>
          <div className="rf-info">
            <div>
              <span className="rf-info__ic"><Icon name="doc" size={34} /></span>
              <span><small>رقم البلاغ المرجعي</small><strong dir="ltr">{done.code}</strong></span>
            </div>
            <div>
              <Icon name="calendar" size={34} />
              <span><small>تاريخ الارسال</small><strong>{fmtDate(done.at)}</strong></span>
            </div>
            <div>
              <Icon name="clock" size={34} />
              <span><small>وقت الارسال</small><strong style={{ direction: 'rtl' }}>{fmtTime(done.at)}</strong></span>
            </div>
          </div>
          <div className="sos-sum" style={{ textAlign: 'start', marginBottom: 14 }}>
            <div><Icon name="warn" size={30} color="var(--color1)" /><span><small>نوع الحالة</small><strong>{done.typeAr}</strong></span></div>
            <div><Icon name="pin" size={30} /><span><small>الموقع</small><strong>{done.where}</strong></span></div>
            <div><Icon name="phone" size={30} /><span><small>رقم الموبايل</small><strong dir="ltr">{done.phone}</strong></span></div>
          </div>
          <div style={{ textAlign: 'start', marginBottom: 10 }}>
            <b style={{ fontSize: 18 }}>الجهات اللي اتبلّغت وحالة كل واحدة:</b>
          </div>
          {done.agencies.map((a) => (
            <div key={a.agency_id} className="sag">
              <div className="sag__h">
                <b>{a.agency_name}</b>
                <span className="sag__now">{STAGES.find((s) => s.id === a.stage)?.label || 'تم إرسال البلاغ'}</span>
              </div>
            </div>
          ))}
          <div className="rf-banner">
            احتفظ برقم البلاغ ورقم موبايلك: تقدر تتابع كل الجهات من صفحة المتابعة حتى من غير حساب. الاستلام بيتأكد بس لما الجهة تفتح البلاغ <Icon name="info" size={30} />
          </div>
          <div className="rf__actions rf__actions--center" style={{ marginTop: 0 }}>
            <Link to="/sos/track" state={{ code: done.code, phone: done.phone }} className="rf-btn">متابعة البلاغ <Icon name="list" size={28} /></Link>
            <Link to="/" className="rf-btn rf-btn--line">العودة إلى الرئيسية <Icon name="home" size={28} /></Link>
          </div>
        </div>
      </main>
    )
  }

  // ===== المراجعة =====
  if (step === 'review') {
    return (
      <main className="rf">
        {busy && <LoadingModal title="جاري إرسال بلاغك..." sub="برجاء الانتظار، نوجّه البلاغ للجهات المختصة" />}
        <div className="rf__wrap" style={{ maxWidth: 900 }}>
          <Steps now={2} />
          <div className="rf__panel">
            <div className="rf__head">
              <Icon name="clipboard" size={56} />
              <div><h1>مراجعة بلاغ SOS</h1><p>راجع البيانات قبل الإرسال</p></div>
            </div>
            {err}
            <div className="sos-sum">
              <div><Icon name="warn" size={34} color="var(--color1)" /><span><small>نوع الحالة</small><strong>{selected?.title}</strong></span></div>
              {(injured || fire || hazards.length > 0) && (
                <div><Icon name="info" size={34} /><span>
                  <small>إجاباتك</small>
                  <strong style={{ fontSize: 15 }}>
                    {injured && <>مصابون: {YES_NO_AR[injured]} · </>}
                    {fire && <>حريق/دخان: {YES_NO_AR[fire]} · </>}
                    {hazards.length > 0 && <>أخطار: {hazards.map((h) => HAZARD_AR[h]).join('، ')}</>}
                  </strong>
                </span></div>
              )}
              <div><Icon name="phone" size={34} /><span><small>رقم الموبايل</small><strong dir="ltr">{cleanPhone}</strong></span></div>
              <div><Icon name="pin" size={34} /><span><small>الموقع</small><strong>{address.trim() || `${lat}, ${lng}`}</strong></span></div>
            </div>
            <div className="sos-prev">
              <b>الجهات اللي هتتبلّغ في نفس اللحظة (بتتحدد تلقائيًا):</b>
              <div className="sos-chips">{preview.map((a) => <span key={a.id} className="sos-chip">{a.name_ar}</span>)}</div>
            </div>
            <div className="rf-note">كل جهة بتستلم بلاغها بأعلى أولوية <Icon name="info" size={30} /></div>
          </div>
          <div className="rf__actions rf__actions--center">
            <button type="button" className="rf-btn" disabled={busy} onClick={submit}>
              {busy ? 'لحظة...' : 'إرسال SOS'} <Icon name="send" size={28} />
            </button>
            <button type="button" className="rf-btn rf-btn--line" disabled={busy} onClick={() => setStep('where')}>
              رجوع لتعديل البيانات <Icon name="arrowLeft" size={28} />
            </button>
          </div>
        </div>
      </main>
    )
  }

  // ===== الموقع + الموبايل (في صفحة واحدة) =====
  if (step === 'where') {
    const d = 0.006
    const mapSrc = locInEgypt
      ? `https://www.openstreetmap.org/export/embed.html?bbox=${+lng - d},${+lat - d},${+lng + d},${+lat + d}&layer=mapnik&marker=${lat},${lng}`
      : `https://www.openstreetmap.org/export/embed.html?bbox=${EGYPT_BBOX}&layer=mapnik`
    return (
      <main className="rf">
        <div className="rf__wrap" style={{ maxWidth: 1100 }}>
          <Steps now={1} />
          <div className="rf__head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 18 }}>
            <span className="rf__headIcon"><Icon name="pin" size={34} color="#fff" /></span>
            <div>
              <h1 style={{ fontSize: 34 }}>مكان الحادث ورقم موبايلك</h1>
              <p style={{ fontSize: 17 }}>الاتنين مطلوبين عشان الجهات توصلك وتتواصل معاك</p>
            </div>
          </div>
          {err}

          <div className="rf-box">
            <div className="rf-box__t">
              <span className="rf-box__ic"><Icon name="pin" size={22} /></span>
              <h3>موقع الحادث <small>بنحدده تلقائيًا، وتقدر تعدّله يدوي</small></h3>
              <span className="sos-req">مطلوب</span>
              <button type="button" className="rf-locate" onClick={locate}><Icon name="locate" size={18} /> استخدم موقعي الحالي</button>
            </div>
            <input className="rf-in" value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)}
              placeholder="اكتب العنوان أو علامة مميزة قريبة (اختياري)" />
            <div className="rf-map">
              <iframe title="خريطة الموقع" src={mapSrc} />
              {!locInEgypt && <div className="rf-map__hint">اضغط "استخدم موقعي الحالي" أو اكتب الإحداثيات (داخل مصر فقط)</div>}
            </div>
            <div className="rf-coords">
              <input className="rf-in" dir="ltr" value={lat} onChange={(e) => { setLat(e.target.value); setLocState('idle') }} placeholder="خط العرض 30.5001" />
              <input className="rf-in" dir="ltr" value={lng} onChange={(e) => { setLng(e.target.value); setLocState('idle') }} placeholder="خط الطول 30.9001" />
            </div>
            {locState === 'asking' && <div className="sos-loc">جاري تحديد موقعك... اسمح للمتصفح بالوصول للموقع</div>}
            {locState === 'ok' && locInEgypt && <div className="sos-loc ok"><Icon name="check" size={16} /> تم تحديد موقعك</div>}
            {locState === 'failed' && !hasLoc && <div className="sos-loc">ما قدرناش نحدد موقعك تلقائيًا، اضغط الزرار أو اكتب الإحداثيات يدوي</div>}
            {hasLoc && !locInEgypt && <div className="rf__err" style={{ marginTop: 10 }}>{EGYPT_OUT_MSG}</div>}
          </div>

          <div className="rf-box">
            <div className="rf-box__t">
              <span className="rf-box__ic"><Icon name="phone" size={22} /></span>
              <h3>رقم موبايلك <small>{user ? 'رقمك المسجّل، وتقدر تعدّله' : 'مصري، عشان الجهات تتصل بيك'}</small></h3>
              <span className="sos-req">مطلوب</span>
            </div>
            <input className="rf-in" dir="ltr" inputMode="tel" value={phone} maxLength={20}
              onChange={(e) => { phoneTouched.current = true; setPhone(e.target.value) }}
              placeholder="01xxxxxxxxx" aria-label="رقم الموبايل" />
            {phone && !cleanPhone && <div className="sos-hint" style={{ color: '#ffb3b9' }}>الرقم لازم يكون موبايل مصري صحيح، مثال: 01012345678</div>}
          </div>

          <div className="rf__actions">
            <button type="button" className="rf-btn" onClick={goReview}><Icon name="arrowLeft" size={22} /> مراجعة البلاغ</button>
            <button type="button" className="rf-btn rf-btn--line" onClick={() => setStep('type')}>رجوع</button>
          </div>
        </div>
      </main>
    )
  }

  // ===== النوع الأساسي + الأسئلة القصيرة =====
  return (
    <main className="rf">
      <div className="rf__wrap" style={{ maxWidth: 1100 }}>
        <Steps now={0} />
        <div className="rf__head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 18 }}>
          <span className="rf__headIcon"><Icon name="warn" size={34} color="#fff" /></span>
          <div>
            <h1 style={{ fontSize: 34 }}>طلب مساعدة عاجلة SOS</h1>
            <p style={{ fontSize: 17 }}>مفيش حاجة محتاجة تسجيل دخول. اختار الحالة وجاوب على أسئلة قصيرة</p>
          </div>
        </div>
        {err}

        <div className="rf-box">
          <div className="rf-box__t">
            <span className="rf-box__ic"><Icon name="warn" size={22} /></span>
            <h3>ما طبيعة الحالة الطارئة؟ <small>اختار نوع واحد أساسي</small></h3>
            <span className="sos-req">مطلوب</span>
          </div>
          <div className="sos-types">
            {PRIMARY_TYPES.map((t) => {
              const m = META[t.key]
              const missing = agencies !== null && !agencyFor(t.key)
              return (
                <button key={t.id} type="button" disabled={missing} aria-pressed={type === t.id}
                  className={`sos-type${type === t.id ? ' on' : ''}`} onClick={() => { setType(t.id); setError('') }}>
                  <img src={m.img} alt="" style={m.flip ? { transform: 'scaleX(-1)' } : undefined} />
                  <span><b>{t.title}</b><small style={{ display: 'block' }}>{t.sub}</small></span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="rf-box">
          <div className="rf-box__t">
            <span className="rf-box__ic"><Icon name="info" size={22} /></span>
            <h3>أسئلة قصيرة <small>اختيارية، بتساعدنا نبلّغ الجهات الصح</small></h3>
          </div>
          <Question title="هل يوجد مصابون أو أشخاص يحتاجون إلى مساعدة طبية؟" value={injured} onChange={setInjured} />
          <Question title="هل يوجد حريق أو دخان أو خطر اشتعال؟" value={fire} onChange={setFire} />
          <div className="sos-q">
            <h4>هل يوجد خطر إضافي في موقع الحادث؟ <small style={{ color: 'var(--sub)', fontWeight: 600 }}>(تقدر تختار أكتر من واحد)</small></h4>
            <div className="sos-checks">
              {HAZARDS.map((h) => (
                <button key={h.id} type="button" className={`sos-check${hazards.includes(h.id) ? ' on' : ''}`}
                  aria-pressed={hazards.includes(h.id)} onClick={() => toggleHazard(h.id)}>
                  <i>{hazards.includes(h.id) && <Icon name="check" size={14} color="#fff" stroke={3.5} />}</i>
                  {h.label}
                </button>
              ))}
            </div>
          </div>
          {preview.length > 0 && (
            <div className="sos-prev">
              <b>الجهات اللي هتتبلّغ في نفس اللحظة (بتتحدد تلقائيًا):</b>
              <div className="sos-chips">{preview.map((a) => <span key={a.id} className="sos-chip">{a.name_ar}</span>)}</div>
            </div>
          )}
        </div>

        <div className="rf__actions">
          <button type="button" className="rf-btn" onClick={goWhere}><Icon name="arrowLeft" size={22} /> التالي</button>
          <Link to="/services" className="rf-btn rf-btn--line">رجوع</Link>
        </div>
        <p className="sos-hint" style={{ textAlign: 'center', marginTop: 10 }}>
          عندك بلاغ SOS سابق؟ <Link to="/sos/track" style={{ color: 'var(--color1)', fontWeight: 800 }}>تابعه من هنا</Link>
        </p>
      </div>
    </main>
  )
}
