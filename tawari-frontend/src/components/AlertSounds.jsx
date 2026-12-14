import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { getCtx, isAudioRunning, playChime, playSiren, unlockAudio } from '../sounds'
import './AlertSounds.css'

const POLL_MS = 6000
const MUTE_KEY = 'tawari_sound_muted'

// تنبيهات صوتية لكل المستخدمين المسجّلين (مواطن / جهة / إدارة):
//  - نغمة عادية لما يوصل إشعار جديد (بلاغ، رد دعم، رسالة، تحديث حالة)
//  - إنذار صفارة + شريط أحمر لموظفي الجهة لما يوصل بلاغ SOS، لحد ما يفتحوا البلاغ أو يبدأوا التعامل معاه
export default function AlertSounds() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [sos, setSos] = useState([])
  const [silenced, setSilenced] = useState([]) // ids إشعارات SOS اللي الموظف كتم صوتها
  const [muted, setMuted] = useState(() => localStorage.getItem(MUTE_KEY) === '1')
  const [locked, setLocked] = useState(false) // المتصفح مانع الصوت لحد ما المستخدم يضغط
  const lastId = useRef(null)
  const missed = useRef(false) // فيه تنبيه فات من غير صوت لأن المتصفح كان مانع الصوت
  const mutedRef = useRef(muted)
  const silencedRef = useRef(silenced)
  mutedRef.current = muted
  silencedRef.current = silenced

  // أول تفاعل مع الصفحة بيفتح الصوت. على الموبايل اللمس بيتحسب تفاعل عند touchend/click/pointerup
  // (مش pointerdown)، فبنسمع لكلهم. وبنفضل نسمع لأن المتصفح ممكن يقفل الصوت تاني.
  useEffect(() => {
    const events = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']
    const unlock = async () => {
      if (isAudioRunning()) { setLocked(false); return } // المتصفح فتح الصوت لوحده
      if (await unlockAudio()) {
        setLocked(false)
        if (missed.current) { missed.current = false; playChime() } // تأكيد إن الصوت اشتغل + تنبيه فات
      }
    }
    events.forEach((e) => window.addEventListener(e, unlock, { passive: true }))
    return () => events.forEach((e) => window.removeEventListener(e, unlock))
  }, [])

  const poll = useCallback(async () => {
    try {
      const d = await api('/notifications/alerts')
      const list = d.sos || []
      setSos(list)
      if (lastId.current === null) {
        lastId.current = d.latest_id // أول مرة: من غير صوت للإشعارات القديمة
        return
      }
      if (d.latest_id > lastId.current) {
        lastId.current = d.latest_id
        window.dispatchEvent(new Event('tawari:alerts-new')) // الجرس يتحدّث فورًا
        const siren = list.some((s) => !silencedRef.current.includes(s.notification_id))
        // لو الإنذار شغّال مش محتاجين النغمة العادية فوقه
        if (!siren && !mutedRef.current) {
          await unlockAudio() // لو المستخدم تفاعل قبل كده والمتصفح قفل الصوت، بنحاول نفتحه
          if (!playChime()) { missed.current = true; setLocked(true) }
        }
      }
    } catch { /* السيرفر مش متاح مؤقتًا */ }
  }, [])

  useEffect(() => {
    lastId.current = null
    setSos([])
    setSilenced([])
    if (!user) return undefined
    poll()
    // نبيّن زرار التفعيل من الأول لو الصوت لسه مقفول (مش بعد ما يفوتنا تنبيه). بنديله لحظة لأن المتصفح
    // لو سامح بالصوت بيحوّل الـ AudioContext لـ running بعد ثواني قليلة من إنشائه.
    getCtx()
    const lockCheck = setTimeout(() => setLocked(!isAudioRunning()), 400)
    const t = setInterval(poll, POLL_MS)
    const onVisible = () => { if (document.visibilityState === 'visible') poll() } // الرجوع للتبويب/التطبيق
    window.addEventListener('tawari:notifications', poll) // بعد قراءة إشعار الإنذار يقف بسرعة
    window.addEventListener('focus', poll)
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(t)
      clearTimeout(lockCheck)
      window.removeEventListener('tawari:notifications', poll)
      window.removeEventListener('focus', poll)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [user, poll])

  const active = sos.filter((s) => !silenced.includes(s.notification_id))
  const alarming = !!user && active.length > 0

  // الصفارة بتتكرر طول ما فيه SOS لسه ما اتفتحش
  useEffect(() => {
    if (!alarming) return undefined
    const ring = async () => {
      await unlockAudio()
      if (!playSiren()) { missed.current = true; setLocked(true) }
    }
    ring()
    const t = setInterval(ring, 2200)
    return () => clearInterval(t)
  }, [alarming])

  const openSos = async (s) => {
    try { await api(`/notifications/${s.notification_id}/read`, { method: 'POST' }) } catch { /* نكمل للبلاغ */ }
    setSos((l) => l.filter((x) => x.notification_id !== s.notification_id))
    window.dispatchEvent(new Event('tawari:notifications'))
    navigate(s.link_url && s.link_url.startsWith('/') ? s.link_url : '/notifications')
  }
  const silence = () => setSilenced((l) => [...l, ...active.map((s) => s.notification_id)])
  const toggleMute = () => {
    const next = !muted
    setMuted(next)
    try { localStorage.setItem(MUTE_KEY, next ? '1' : '0') } catch { /* ignore */ }
    if (!next) playChime()
  }
  const enable = async () => {
    if (await unlockAudio()) {
      setLocked(false)
      if (missed.current) { missed.current = false; playChime() }
    }
  }

  if (!user) return null
  const first = active[0]

  return (
    <>
      {alarming && first && (
        <div className="alert-sos" role="alert" aria-live="assertive">
          <span className="alert-sos__ic" aria-hidden="true">🚨</span>
          <span className="alert-sos__t">
            <b>بلاغ SOS عاجل!</b>
            <small dir="ltr">{first.tracking_code}{active.length > 1 ? ` (+${active.length - 1} أخرى)` : ''}</small>
          </span>
          <button type="button" className="alert-sos__open" onClick={() => openSos(first)}>فتح البلاغ</button>
          <button type="button" className="alert-sos__mute" onClick={silence}>كتم الصوت</button>
        </div>
      )}
      {locked && (
        <button type="button" className="snd-unlock" onClick={enable}>اضغط هنا لتفعيل التنبيهات الصوتية</button>
      )}
      <button type="button" className="snd-toggle" onClick={toggleMute} aria-pressed={muted}
        title={muted ? 'تشغيل صوت الإشعارات' : 'كتم صوت الإشعارات (إنذار SOS لا يتأثر)'} aria-label="صوت الإشعارات">
        {muted ? '🔕' : '🔔'}
      </button>
    </>
  )
}
