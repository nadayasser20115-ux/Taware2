import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { enqueue } from '../offlineQueue'
import QueuedDone from '../components/QueuedDone'
import { useAuth } from '../auth'
import { AGENCY_META, metaForAgency } from '../agencyMeta'
import { EGYPT_OUT_MSG, isInEgypt } from '../egypt'
import Icon from '../components/Icons'
import { LoadingModal } from '../components/Modal'
import './ReportFlow.css'
import './Sos.css'

const TYPES = [
  { id: 'ambulance', key: 'medical', title: 'إسعاف', sub: 'إصابات أو حالة طبية طارئة' },
  { id: 'fire', key: 'fire', title: 'مطافي', sub: 'حريق أو دخان أو خطر اشتعال' },
  { id: 'police', key: 'police', title: 'شرطة', sub: 'اعتداء أو تهديد أو جريمة' },
]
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
  const items = ['بيانات الطوارئ', 'مراجعة وإرسال']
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

export default function SosPage() {
  const { user, loading } = useAuth()
  const [step, setStep] = useState('form')
  const [agencies, setAgencies] = useState(null)
  const [type, setType] = useState(null)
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

  useEffect(() => { window.scrollTo(0, 0) }, [step, done])
  useEffect(() => { api('/agencies').then(setAgencies).catch((e) => { setAgencies([]); setError(e.message) }) }, [])

  // المسجّل: رقمه المسجّل يتملّى لوحده ويقدر يعدّله
  useEffect(() => {
    if (user && !phoneTouched.current) setPhone(toLocal(user.phone))
  }, [user])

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
  // طلب الموقع تلقائيًا أول ما الصفحة تفتح
  useEffect(() => { locate() }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const agencyFor = (key) => (agencies || []).find((a) => metaForAgency(a)?.key === key) || null
  const selected = TYPES.find((t) => t.id === type) || null
  const selectedAgency = selected ? agencyFor(selected.key) : null
  const hasLoc = lat !== '' && lng !== '' && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))
  const locInEgypt = hasLoc && isInEgypt(Number(lat), Number(lng))
  const cleanPhone = normalizePhone(phone)

  const validate = () => {
    if (!selected) return 'اختار نوع الحالة: إسعاف أو مطافي أو شرطة'
    if (!selectedAgency) return 'الجهة دي غير متاحة حاليًا، جرّب اختيار تاني أو اتصل بالطوارئ مباشرة'
    if (!cleanPhone) return 'اكتب رقم موبايل مصري صحيح (مثال: 01012345678)'
    if (!hasLoc) return 'حدد موقعك الأول: اضغط "استخدم موقعي الحالي" أو اكتب الإحداثيات'
    if (!locInEgypt) return EGYPT_OUT_MSG
    return ''
  }
  const goReview = () => {
    const v = validate()
    setError(v)
    if (!v) setStep('review')
  }

  const submit = async () => {
    const v = validate()
    if (v) { setError(v); setStep('form'); return }
    setBusy(true)
    setError('')
    const payload = {
      agency_id: selectedAgency.id, latitude: Number(lat), longitude: Number(lng),
      address_text: address.trim() || undefined, guest_phone: cleanPhone,
      description: `طلب مساعدة عاجلة (SOS) — ${selected.title}`,
      subtype_ids: [], is_unknown_subtype: false, is_sos: true, idempotency_key: idem.current,
    }
    // مفيش نت: البلاغ بيتحفظ على الجهاز وبيتبعت أول ما النت يرجع (ولازم نوضّح إنه لسه ما وصلش)
    const saveOffline = async () => {
      await enqueue({ id: idem.current, kind: 'sos', path: '/reports/sos', body: payload, photo: null, userId: user?.id || null })
      setDone({ queued: true })
    }
    try {
      if (!navigator.onLine) { await saveOffline(); return }
      const data = await api('/reports/sos', { method: 'POST', body: payload })
      setDone({
        code: data.report.tracking_code, at: new Date(data.report.created_at || Date.now()),
        type: selected.title, agency: selectedAgency.name_ar, phone: cleanPhone,
        where: address.trim() || `${lat}, ${lng}`,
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
          <h1>تم إرسال بلاغ SOS بنجاح!</h1>
          <p>وصل بلاغك لـ {done.agency}، وبيظهر في أول قائمة الجهة بأعلى أولوية</p>
          <div className="rf-info">
            <div>
              <span className="rf-info__ic"><Icon name="doc" size={34} /></span>
              <span><small>رقم البلاغ</small><strong>{done.code}</strong></span>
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
          <div className="rf-banner">
            {user
              ? <>يمكنك متابعة حالة البلاغ من خلال صفحة متابعة البلاغ <Icon name="info" size={30} /></>
              : <>احتفظ برقم البلاغ، ولمتابعة حالته سجّل دخولك أو أنشئ حسابًا <Icon name="info" size={30} /></>}
          </div>
          <div className="rf__actions rf__actions--center" style={{ marginTop: 0 }}>
            <Link to="/" className="rf-btn">العودة إلى الرئيسية <Icon name="home" size={28} /></Link>
            {user
              ? <Link to={`/track?code=${done.code}`} className="rf-btn rf-btn--line">متابعة البلاغ <Icon name="list" size={28} /></Link>
              : <Link to="/login" state={{ from: `/track?code=${done.code}` }} className="rf-btn rf-btn--line">تسجيل الدخول للمتابعة <Icon name="list" size={28} /></Link>}
          </div>
        </div>
      </main>
    )
  }

  // ===== المراجعة =====
  if (step === 'review') {
    return (
      <main className="rf">
        {busy && <LoadingModal title="جاري إرسال بلاغك..." sub="برجاء الانتظار، نوجّه البلاغ للجهة المختصة" />}
        <div className="rf__wrap" style={{ maxWidth: 900 }}>
          <Steps now={1} />
          <div className="rf__panel">
            <div className="rf__head">
              <Icon name="clipboard" size={56} />
              <div><h1>مراجعة بلاغ SOS</h1><p>راجع البيانات قبل الإرسال</p></div>
            </div>
            {err}
            <div className="sos-sum">
              <div><Icon name="warn" size={34} color="var(--color1)" /><span><small>نوع الحالة</small><strong>{selected?.title} — {selectedAgency?.name_ar}</strong></span></div>
              <div><Icon name="phone" size={34} /><span><small>رقم الموبايل</small><strong dir="ltr">{cleanPhone}</strong></span></div>
              <div><Icon name="pin" size={34} /><span><small>الموقع</small><strong>{address.trim() || `${lat}, ${lng}`}</strong></span></div>
            </div>
            <div className="rf-note">بعد الإرسال هيظهر بلاغك للجهة بأعلى أولوية <Icon name="info" size={30} /></div>
          </div>
          <div className="rf__actions rf__actions--center">
            <button type="button" className="rf-btn" disabled={busy} onClick={submit}>
              {busy ? 'لحظة...' : 'تأكيد وإرسال SOS'} <Icon name="send" size={28} />
            </button>
            <button type="button" className="rf-btn rf-btn--line" disabled={busy} onClick={() => setStep('form')}>
              رجوع لتعديل البيانات <Icon name="arrowLeft" size={28} />
            </button>
          </div>
        </div>
      </main>
    )
  }

  // ===== الإدخال: النوع ← الموبايل ← الموقع =====
  const d = 0.006
  const mapSrc = locInEgypt
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${+lng - d},${+lat - d},${+lng + d},${+lat + d}&layer=mapnik&marker=${lat},${lng}`
    : `https://www.openstreetmap.org/export/embed.html?bbox=${EGYPT_BBOX}&layer=mapnik`

  return (
    <main className="rf">
      <div className="rf__wrap" style={{ maxWidth: 1100 }}>
        <Steps now={0} />
        <div className="rf__head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 18 }}>
          <span className="rf__headIcon"><Icon name="warn" size={34} color="#fff" /></span>
          <div>
            <h1 style={{ fontSize: 34 }}>طلب مساعدة عاجلة SOS</h1>
            <p style={{ fontSize: 17 }}>مفيش حاجة محتاجة تسجيل دخول، اختار الحالة واكتب رقمك وحدد موقعك</p>
          </div>
        </div>
        {err}

        <div className="rf-box">
          <div className="rf-box__t">
            <span className="rf-box__ic"><Icon name="warn" size={22} /></span>
            <h3>ما نوع الحالة الطارئة؟ <small>اختار جهة واحدة</small></h3>
            <span className="sos-req">مطلوب</span>
          </div>
          <div className="sos-types">
            {TYPES.map((t) => {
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
            <span className="rf-box__ic"><Icon name="phone" size={22} /></span>
            <h3>رقم موبايلك <small>عشان الجهة تتصل بيك</small></h3>
            <span className="sos-req">مطلوب</span>
          </div>
          <input className="rf-in" dir="ltr" inputMode="tel" value={phone} maxLength={20}
            onChange={(e) => { phoneTouched.current = true; setPhone(e.target.value) }}
            placeholder="01xxxxxxxxx" aria-label="رقم الموبايل" />
          {phone && !cleanPhone && <div className="sos-hint" style={{ color: '#ffb3b9' }}>الرقم لازم يكون موبايل مصري صحيح، مثال: 01012345678</div>}
        </div>

        <div className="rf-box">
          <div className="rf-box__t">
            <span className="rf-box__ic"><Icon name="pin" size={22} /></span>
            <h3>موقعك الحالي <small>بنحدده تلقائيًا، وتقدر تعدّله يدوي</small></h3>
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

        <div className="rf__actions">
          <button type="button" className="rf-btn" onClick={goReview}><Icon name="arrowLeft" size={22} /> مراجعة البلاغ</button>
          <Link to="/services" className="rf-btn rf-btn--line">رجوع</Link>
        </div>
      </div>
    </main>
  )
}
