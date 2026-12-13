import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { EGYPT_OUT_MSG, isInEgypt } from '../egypt'
import { api, uploadReportImage } from '../api'
import { enqueue } from '../offlineQueue'
import QueuedDone from '../components/QueuedDone'
import { useAuth } from '../auth'
import Icon from '../components/Icons'
import { LoadingModal } from '../components/Modal'
import './ReportFlow.css'

const pad = (n) => String(n).padStart(2, '0')
const fmtDate = (d) => `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())}`
const fmtTime = (d) => d.toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })

function Steps({ now }) {
  const items = ['نوع المشكلة', 'تفاصيل المشكلة', 'مراجعة وإرسال']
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

// حدود الخريطة الافتراضية = مصر كلها
const EGYPT_BBOX = '24.7,21.9,37.0,31.8'
const DRAFT_KEY = 'tawari_report_draft'
// بنصغّر الصورة قبل الرفع ونحوّلها JPEG، ونقلّل الجودة/المقاس تدريجيًا لحد ما تبقى أقل من ~500 كيلوبايت
// (أغلب السيرفرات والبروكسيات بتقفل الطلبات الكبيرة)
function shrinkImage(dataUrl, targetBytes = 500 * 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const steps = [[1600, 0.82], [1400, 0.75], [1200, 0.7], [1024, 0.65], [900, 0.6], [720, 0.55]]
      const draw = (maxSide, q) => new Promise((res) => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.width * k))
        c.height = Math.max(1, Math.round(img.height * k))
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0, c.width, c.height)
        c.toBlob((b) => res(b), 'image/jpeg', q)
      })
      ;(async () => {
        let last = null
        for (const [side, q] of steps) {
          last = await draw(side, q)
          if (!last) return reject(new Error('تعذر تجهيز الصورة'))
          if (last.size <= targetBytes) break
        }
        resolve(last)
      })()
    }
    img.onerror = () => reject(new Error('الصورة غير صالحة'))
    img.src = dataUrl
  })
}

const readDraft = (agencyId) => {
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT_KEY) || 'null')
    // المسودة صالحة لنفس الجهة ولمدة 30 دقيقة بس
    return d && d.agencyId === agencyId && Date.now() - (d.ts || 0) < 30 * 60 * 1000 ? d : null
  } catch { return null }
}

export default function ReportPage() {
  const { user, loading } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const agencyId = Number(params.get('agency'))
  const isSos = params.get('sos') === '1'

  // مسودة بلاغ اتحفظت قبل ما الزائر يسجّل دخول (بتتحمّل مرة واحدة)
  const draft = useRef(isSos ? null : readDraft(agencyId))
  const d0 = draft.current
  const [step, setStep] = useState(isSos ? 'details' : d0 ? 'review' : 'type')
  const [agency, setAgency] = useState(null)
  const [subtypes, setSubtypes] = useState([])
  const [picked, setPicked] = useState(d0?.picked || [])
  const [unknown, setUnknown] = useState(d0?.unknown || false)
  const [desc, setDesc] = useState(d0?.desc || '')
  const [address, setAddress] = useState(d0?.address || '')
  const [lat, setLat] = useState(d0?.lat || '')
  const [lng, setLng] = useState(d0?.lng || '')
  const [guestName, setGuestName] = useState('')
  const [guestPhone, setGuestPhone] = useState('')
  const [photo, setPhoto] = useState(null)
  const [dups, setDups] = useState(null)
  const [done, setDone] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const idem = useRef(d0?.idem || crypto.randomUUID())
  const fileRef = useRef(null)

  useEffect(() => {
    if (!agencyId) return
    api('/agencies').then((all) => setAgency(all.find((a) => a.id === agencyId) || null)).catch(() => {})
    api(`/agencies/${agencyId}/subtypes`).then(setSubtypes).catch((e) => setError(e.message))
  }, [agencyId])

  useEffect(() => { window.scrollTo(0, 0) }, [step, dups, done])

  // الـ SOS مفتوح للزوار، والبلاغ العادي بيطلب تسجيل دخول عند الإرسال (والسيرفر بيتحقق برضه)
  if (loading) return <main className="rf" />
  if (isSos) return <Navigate to="/sos" replace />
  if (!agencyId) return <Navigate to="/services" replace />
  // البلاغ العادي محتاج حساب من أول الصفحة (والسيرفر بيتحقق برضه)
  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search, notice: 'سجّل دخولك أو أنشئ حسابًا لتقديم بلاغ، وهترجع لنفس الخدمة بعد التسجيل.' }} />
  }

  const hasLoc = lat !== '' && lng !== '' && !Number.isNaN(Number(lat)) && !Number.isNaN(Number(lng))
  const locInEgypt = hasLoc && isInEgypt(Number(lat), Number(lng))
  const typeText = isSos ? 'طلب مساعدة عاجلة (SOS)'
    : unknown ? 'لا أعرف نوع المشكلة'
    : subtypes.filter((s) => picked.includes(s.id)).map((s) => s.title_ar).join('، ')

  const toggle = (id) => { setUnknown(false); setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])) }

  const locate = () => {
    setError('')
    if (!navigator.geolocation) return setError('المتصفح مش بيدعم تحديد الموقع، اكتب الإحداثيات يدوي')
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!isInEgypt(p.coords.latitude, p.coords.longitude)) {
          setLat(''); setLng('')
          return setError(EGYPT_OUT_MSG)
        }
        setLat(p.coords.latitude.toFixed(6)); setLng(p.coords.longitude.toFixed(6))
      },
      () => setError('ما قدرناش نحدد موقعك، اسمح للمتصفح بالموقع أو اكتب الإحداثيات يدوي'),
    )
  }

  const pickPhoto = (e) => {
    const f = e.target.files?.[0]
    if (!f) return
    if (f.size > 5 * 1024 * 1024) return setError('حجم الصورة لازم يكون أقل من 5 ميجا')
    const r = new FileReader()
    r.onload = () => setPhoto(r.result)
    r.readAsDataURL(f)
  }

  const goDetails = () => {
    setError('')
    if (!unknown && picked.length === 0) return setError('اختار نوع المشكلة أو "لا أعرف نوع المشكلة"')
    setStep('details')
  }
  const goReview = () => {
    setError('')
    if (!hasLoc) return setError('حدد موقع البلاغ الأول')
    if (!locInEgypt) return setError(EGYPT_OUT_MSG)
    setStep('review')
  }

  const create = async () => {
    setBusy(true)
    setError('')
    const path = isSos ? '/reports/sos' : '/reports'
    const payload = {
      agency_id: agencyId, latitude: Number(lat), longitude: Number(lng), description: desc,
      address_text: address, subtype_ids: unknown ? [] : picked, is_unknown_subtype: unknown,
      is_sos: isSos, idempotency_key: idem.current,
      ...(isSos && !user ? { guest_name: guestName.trim() || undefined, guest_phone: guestPhone.trim() || undefined } : {}),
    }
    // مفيش نت: نحفظ البلاغ على الجهاز، وبيتبعت لوحده لما النت يرجع (بنفس المفتاح فمش بيتكرر)
    const saveOffline = async () => {
      const blob = photo ? await shrinkImage(photo).catch(() => null) : null
      await enqueue({ id: idem.current, kind: isSos ? 'sos' : 'report', path, body: payload, photo: blob, userId: user?.id || null })
      sessionStorage.removeItem(DRAFT_KEY)
      setDups(null)
      setDone({ queued: true, isSos })
    }
    try {
      if (!navigator.onLine) { await saveOffline(); return }
      const data = await api(path, { method: 'POST', body: payload })
      sessionStorage.removeItem(DRAFT_KEY)
      setDups(null)
      // الصورة بتترفع للسيرفر مع البلاغ وتظهر للجهة. لو فشلت البلاغ نفسه بيفضل متسجّل.
      let photoStatus = photo ? 'failed' : 'none'
      let photoError = ''
      if (photo && !data.report?.id) photoError = 'السيرفر ما رجّعش رقم البلاغ'
      if (photo && data.report?.id) {
        try {
          await uploadReportImage(data.report.id, await shrinkImage(photo))
          photoStatus = 'ok'
        } catch (pe) {
          photoError = pe.message || ''
          console.error('photo upload failed:', pe)
        }
      }
      setDone({ code: data.report.tracking_code, at: new Date(data.report.created_at || Date.now()), joined: false, photoStatus, photoError })
    } catch (e) {
      if (e.network) {
        try { await saveOffline(); return } catch { /* التخزين المحلي مش متاح */ }
      }
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const submit = async () => {
    setError('')
    if (!locInEgypt) return setError(EGYPT_OUT_MSG)

    // بلاغ عادي من غير تسجيل دخول: نحفظ اللي اتكتب ونحوّل لتسجيل الدخول، وبعدها يرجع لنفس الخطوة
    if (!user && !isSos) {
      try {
        sessionStorage.setItem(DRAFT_KEY, JSON.stringify({
          agencyId, picked, unknown, desc, address, lat, lng, idem: idem.current, ts: Date.now(),
        }))
      } catch { /* لو التخزين مش متاح نكمل التحويل برضه */ }
      return navigate('/login', { state: { from: location.pathname + location.search, notice: 'سجّل دخولك أو أنشئ حسابًا لإرسال البلاغ، وبياناتك محفوظة.' } })
    }

    setBusy(true)
    // الزائر في SOS ما بيعملش فحص تكرار (محتاج حساب للانضمام) — نبعت علطول
    if (!user) { await create(); return }
    try {
      const found = await api('/reports/check-duplicates', {
        method: 'POST', body: { agency_id: agencyId, latitude: Number(lat), longitude: Number(lng) },
      })
      if (found.length > 0) { setDups(found); setBusy(false); return }
    } catch { /* لو فحص التكرار فشل نكمل عادي */ }
    await create()
  }

  const join = async (id) => {
    setBusy(true)
    setError('')
    try {
      const r = await api(`/reports/${id}/join`, { method: 'POST' })
      setDups(null)
      setDone({ code: r.report.tracking_code, at: new Date(), joined: true })
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }

  const err = error && <div className="rf__err">{error}</div>

  // ===== تم الإرسال =====
  if (done?.queued) return <QueuedDone isSos={done.isSos} />
  if (done) {
    return (
      <main className="rf">
        <div className="rf__wrap rf__panel rf-done">
          <div className="rf-emblem"><div><Icon name="check" size={92} color="#fff" stroke={2.6} /></div></div>
          <h1>{done.joined ? 'تم انضمامك للبلاغ بنجاح!' : 'تم ارسال البلاغ بنجاح!'}</h1>
          <p>{done.joined ? 'هيوصلك أي تحديث على البلاغ ده' : 'تم تسجيل بلاغك وسيتم مراجعته من قبل الجهات المختصة'}</p>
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
          {done.photoStatus === 'ok' && <div className="rf-banner">تم رفع الصورة مع البلاغ وهتظهر للجهة <Icon name="info" size={30} /></div>}
          {done.photoStatus === 'failed' && <div className="rf__err" style={{ maxWidth: 900, margin: '0 auto 20px' }}>البلاغ اتبعت، لكن الصورة ما اترفعتش{done.photoError ? ` (السبب: ${done.photoError})` : ''}. تقدر توضّح المشكلة في وصف البلاغ.</div>}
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

  // ===== في بلاغ قريب =====
  if (dups) {
    return (
      <main className="rf">
        <div className="rf__wrap rf__panel" style={{ maxWidth: 900 }}>
          <div className="rf__head">
            <span className="rf__headIcon"><Icon name="warn" size={34} color="#fff" /></span>
            <div><h1>في بلاغ قريب منك</h1><p>لو هو نفس المشكلة انضم له بدل ما تبعت بلاغ جديد</p></div>
          </div>
          {err}
          {dups.map((d) => (
            <div className="rf-dup" key={d.id}>
              <div className="rf-dup__top"><span dir="ltr">{d.tracking_code}</span><span>عدد المبلّغين: {d.reporters_count}</span></div>
              <p>{d.description || 'بدون وصف'}{d.address_text ? ` — ${d.address_text}` : ''}</p>
              <button type="button" className="rf-btn rf-btn--sm" disabled={busy} onClick={() => join(d.id)}>انضم لهذا البلاغ</button>
            </div>
          ))}
          <div className="rf__actions">
            <button type="button" className="rf-btn rf-btn--line" disabled={busy} onClick={create}>ده بلاغ مختلف، ابعت بلاغ جديد</button>
            <button type="button" className="rf-btn rf-btn--line" disabled={busy} onClick={() => setDups(null)}>رجوع</button>
          </div>
        </div>
      </main>
    )
  }

  // ===== الخطوة 3: مراجعة البلاغ =====
  if (step === 'review') {
    return (
      <main className="rf">
        {busy && !dups && <LoadingModal title="جاري إرسال بلاغك..." sub="برجاء الانتظار، نوجّه البلاغ للجهة المختصة" />}
        <div className="rf__wrap">
          <div className="rf__panel">
            <div className="rf__head">
              <Icon name="clipboard" size={56} />
              <div><h1>مراجعة البلاغ</h1><p>يرجى مراجعة بيانات البلاغ قبل الإرسال</p></div>
            </div>
            {err}
            <div className="rf-review">
              <div>
                <div className="rf-row">
                  <Icon name="warn" size={36} color="var(--color1)" />
                  <div><h3>نوع المشكلة</h3><p>{typeText || '—'}</p></div>
                </div>
                <div className="rf-row">
                  <Icon name="doc" size={34} />
                  <div><h3>وصف المشكلة</h3><p>{desc.trim() || 'لم يتم إدخال وصف'}</p></div>
                </div>
                <div className="rf-row">
                  <Icon name="pin" size={34} />
                  <div><h3>الموقع الجغرافي</h3><p>{address.trim() || `${lat}, ${lng}`}</p></div>
                </div>
              </div>
              <div className="rf-photo">
                {photo ? <img src={photo} alt="صورة البلاغ" /> : (
                  <div>
                    <Icon name="image" size={72} />
                    <p style={{ margin: '14px 0 20px' }}>لا توجد صورة مرفوعة بعد</p>
                    <button type="button" className="rf-btn rf-btn--line rf-btn--sm" style={{ borderRadius: 30 }} onClick={() => setStep('details')}>
                      إضافة صورة <Icon name="camera" size={24} />
                    </button>
                  </div>
                )}
              </div>
            </div>
            <div className="rf-note">يرجى التأكد من صحة البيانات قبل الضغط على تأكيد الإرسال <Icon name="info" size={30} /></div>
          </div>
          <div className="rf__actions rf__actions--center">
            <button type="button" className="rf-btn" disabled={busy} onClick={submit}>
              {busy ? 'لحظة...' : 'تأكيد وإرسال البلاغ'} <Icon name="send" size={28} />
            </button>
            <button type="button" className="rf-btn rf-btn--line" disabled={busy} onClick={() => setStep('details')}>
              رجوع لتعديل البيانات <Icon name="arrowLeft" size={28} />
            </button>
          </div>
        </div>
      </main>
    )
  }

  // ===== الخطوة 2: تفاصيل المشكلة =====
  if (step === 'details') {
    const d = 0.006
    // الخريطة بتفتح على مصر كلها، ولما يتحدد موقع داخل مصر بتقرّب عليه
    const mapSrc = locInEgypt
      ? `https://www.openstreetmap.org/export/embed.html?bbox=${+lng - d},${+lat - d},${+lng + d},${+lat + d}&layer=mapnik&marker=${lat},${lng}`
      : `https://www.openstreetmap.org/export/embed.html?bbox=${EGYPT_BBOX}&layer=mapnik`
    return (
      <main className="rf">
        <div className="rf__wrap">
          <Steps now={1} />
          <div className="rf__head" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 18 }}>
            <div>
              <span className="rf-tag">{isSos ? 'طلب عاجل' : 'بلاغ جديد'}</span>
              <h1 style={{ fontSize: 34 }}>تقديم بلاغ جديد</h1>
              <p style={{ fontSize: 17 }}>{agency ? `الجهة: ${agency.name_ar}` : 'اكتب تفاصيل المشكلة وحدد موقعها'}{typeText ? ` — ${typeText}` : ''}</p>
            </div>
          </div>
          {err}
          <div className="rf-grid2">
            <div>
              <div className="rf-box">
                <div className="rf-box__t">
                  <span className="rf-box__ic"><Icon name="doc" size={22} /></span>
                  <h3>وصف المشكلة <small>اكتب أي تفاصيل تساعد الجهة توصل بسرعة</small></h3>
                  <span className="rf-tag rf-tag--opt">اختياري</span>
                </div>
                <textarea className="rf-in" value={desc} maxLength={1000} onChange={(e) => setDesc(e.target.value)}
                  placeholder="مثال: يوجد تسريب مياه كبير أمام المبنى ويعيق حركة السيارات..." />
                <div className="rf-count">{desc.length} / 1000</div>
              </div>
              {isSos && !user && (
                <div className="rf-box">
                  <div className="rf-box__t">
                    <span className="rf-box__ic"><Icon name="phone" size={22} /></span>
                    <h3>بيانات التواصل <small>عشان الجهة تقدر تتصل بيك لو احتاجت</small></h3>
                    <span className="rf-tag rf-tag--opt">اختياري</span>
                  </div>
                  <div className="rf-coords" style={{ marginTop: 0 }}>
                    <input className="rf-in" value={guestName} maxLength={100} onChange={(e) => setGuestName(e.target.value)} placeholder="الاسم (اختياري)" />
                    <input className="rf-in" dir="ltr" inputMode="tel" value={guestPhone} maxLength={30} onChange={(e) => setGuestPhone(e.target.value)} placeholder="رقم الموبايل 01xxxxxxxxx" />
                  </div>
                </div>
              )}
              <div className="rf-box">
                <div className="rf-box__t">
                  <span className="rf-box__ic"><Icon name="image" size={22} /></span>
                  <h3>أضف صور المشكلة <small>الصورة بتساعد الجهة تفهم الموقف</small></h3>
                  <span className="rf-tag rf-tag--opt">اختياري</span>
                </div>
                <input ref={fileRef} type="file" accept="image/png,image/jpeg" hidden onChange={pickPhoto} />
                <div className="rf-drop" role="button" tabIndex={0} onClick={() => fileRef.current?.click()}
                  onKeyDown={(e) => e.key === 'Enter' && fileRef.current?.click()}>
                  {photo ? <img src={photo} alt="معاينة الصورة" /> : (
                    <div><Icon name="image" size={44} /><strong>اضغط لاختيار صورة</strong>حد أقصى 5 ميجا، JPG أو PNG</div>
                  )}
                </div>
                {photo && <button type="button" className="rf-locate" style={{ background: '#4a2332', color: '#ffd5d8', marginTop: 10 }} onClick={() => setPhoto(null)}>حذف الصورة</button>}
              </div>
            </div>

            <div className="rf-box">
              <div className="rf-box__t">
                <span className="rf-box__ic"><Icon name="pin" size={22} /></span>
                <h3>حدد موقع المشكلة <small>استخدم موقعك الحالي أو اكتب الإحداثيات</small></h3>
                <span className="rf-tag">مطلوب</span>
                <button type="button" className="rf-locate" onClick={locate}><Icon name="locate" size={18} /> استخدم موقعي الحالي</button>
              </div>
              <input className="rf-in" value={address} maxLength={500} onChange={(e) => setAddress(e.target.value)}
                placeholder="اكتب العنوان بالتفصيل (اختياري) — مثال: شارع التحرير، الدقي" />
              <div className="rf-map">
                <iframe title="خريطة الموقع" src={mapSrc} />
                {!locInEgypt && <div className="rf-map__hint">اضغط "استخدم موقعي الحالي" أو اكتب الإحداثيات (داخل مصر فقط)</div>}
              </div>
              <div className="rf-coords">
                <input className="rf-in" dir="ltr" value={lat} onChange={(e) => setLat(e.target.value)} placeholder="خط العرض 30.5001" />
                <input className="rf-in" dir="ltr" value={lng} onChange={(e) => setLng(e.target.value)} placeholder="خط الطول 30.9001" />
              </div>
              {hasLoc && !locInEgypt && <div className="rf__err" style={{ marginTop: 10 }}>{EGYPT_OUT_MSG}</div>}
            </div>
          </div>

          <div className="rf__actions">
            <button type="button" className="rf-btn rf-btn--sm" onClick={goReview}><Icon name="arrowLeft" size={20} /> مراجعة وإرسال</button>
            <button type="button" className="rf-btn rf-btn--sm" onClick={() => (isSos ? navigate('/services') : setStep('type'))}>رجوع</button>
          </div>
        </div>
      </main>
    )
  }

  // ===== الخطوة 1: نوع المشكلة =====
  return (
    <main className="rf">
      <div className="rf__wrap" style={{ maxWidth: 1180 }}>
        <div className="rf__panel rf__head" style={{ padding: '30px 32px' }}>
          <span className="rf__headIcon"><Icon name="plus" size={32} color="#fff" /></span>
          <div>
            <h1 style={{ fontSize: 32 }}>{agency?.name_ar || 'إرسال بلاغ'}</h1>
            <p style={{ fontSize: 16 }}>اختر نوع المشكلة لتوجيه البلاغ إلى الفريق المناسب</p>
          </div>
        </div>
        <div className="rf__q">ما نوع المشكلة؟</div>
        <div className="rf__qsub">يمكنك اختيار أكثر من نوع إذا لزم الأمر</div>
        {err}
        <div className="rf-types">
          {subtypes.map((s) => (
            <label key={s.id} className={`rf-type${picked.includes(s.id) && !unknown ? ' on' : ''}`}>
              <input type="checkbox" checked={picked.includes(s.id) && !unknown} onChange={() => toggle(s.id)} />
              {s.title_ar}
            </label>
          ))}
        </div>
        <button type="button" className={`rf-unknown${unknown ? ' on' : ''}`} onClick={() => { setUnknown(!unknown); setPicked([]) }}>
          <Icon name="help" size={20} /> لا أعرف نوع المشكلة
        </button>
        <div className="rf__actions">
          <button type="button" className="rf-btn rf-btn--sm" onClick={goDetails}><Icon name="arrowRight" size={20} /> متابعة</button>
          <Link to="/services" className="rf-btn rf-btn--sm">رجوع</Link>
        </div>
      </div>
    </main>
  )
}
