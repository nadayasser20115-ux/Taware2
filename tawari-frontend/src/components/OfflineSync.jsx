import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { flushQueue, listQueue, removeFromQueue } from '../offlineQueue'
import './OfflineSync.css'

const RETRY_MS = 15000

// حالة الاتصال + إرسال البلاغات المحفوظة أوتوماتيك + زرار تثبيت التطبيق
export default function OfflineSync() {
  const { user, loading } = useAuth()
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine)
  const [items, setItems] = useState([])
  const [sent, setSent] = useState(null)
  const [needLogin, setNeedLogin] = useState(false)
  const [installEvt, setInstallEvt] = useState(null)
  const busy = useRef(false)

  const refresh = useCallback(async () => {
    try { setItems(await listQueue()) } catch { setItems([]) }
  }, [])

  const flush = useCallback(async () => {
    if (loading || busy.current || !navigator.onLine) return
    busy.current = true
    try {
      const r = await flushQueue({ userId: user?.id || null })
      setNeedLogin(r.needLogin)
      if (r.sent.length) {
        setSent(r.sent[r.sent.length - 1])
        window.dispatchEvent(new Event('tawari:notifications'))
      }
    } catch { /* نحاول في الدورة الجاية */ } finally {
      busy.current = false
      refresh()
    }
  }, [loading, user, refresh])

  useEffect(() => {
    refresh()
    flush()
    const t = setInterval(flush, RETRY_MS)
    const on = () => { setOnline(true); flush() }
    const off = () => setOnline(false)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    window.addEventListener('tawari:queue', refresh)
    return () => {
      clearInterval(t)
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
      window.removeEventListener('tawari:queue', refresh)
    }
  }, [flush, refresh])

  // نخزّن قايمة الجهات وأنواع المشاكل مرة في الجلسة عشان نموذج البلاغ يفتح من غير نت
  useEffect(() => {
    if (!navigator.onLine) return
    api('/agencies').then((l) => l.forEach((a) => api(`/agencies/${a.id}/subtypes`).catch(() => {}))).catch(() => {})
  }, [])

  // تثبيت التطبيق على الموبايل
  useEffect(() => {
    const before = (e) => { e.preventDefault(); setInstallEvt(e) }
    const done = () => setInstallEvt(null)
    window.addEventListener('beforeinstallprompt', before)
    window.addEventListener('appinstalled', done)
    return () => {
      window.removeEventListener('beforeinstallprompt', before)
      window.removeEventListener('appinstalled', done)
    }
  }, [])
  const install = async () => {
    if (!installEvt) return
    installEvt.prompt()
    try { await installEvt.userChoice } catch { /* ignore */ }
    setInstallEvt(null)
  }

  useEffect(() => {
    if (!sent) return undefined
    const t = setTimeout(() => setSent(null), 15000)
    return () => clearTimeout(t)
  }, [sent])

  const pending = items.filter((i) => !i.failed)
  const failed = items.filter((i) => i.failed)
  const standalone = typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches

  return (
    <>
      {!online && (
        <div className="osync osync--off" role="status">
          <b>أنت غير متصل بالإنترنت</b>
          <span>{pending.length > 0 ? `${pending.length} بلاغ محفوظ على جهازك وهيتبعت لما النت يرجع` : 'تقدر تجهّز بلاغ وهيتحفظ ويتبعت لما النت يرجع'}</span>
        </div>
      )}
      {online && pending.length > 0 && (
        <div className="osync osync--wait" role="status">
          <b>{needLogin ? 'سجّل دخولك لإرسال البلاغات المحفوظة' : `جاري إرسال ${pending.length} بلاغ محفوظ...`}</b>
          {needLogin && <Link to="/login">تسجيل الدخول</Link>}
        </div>
      )}
      {failed.map((f) => (
        <div key={f.id} className="osync osync--err" role="alert">
          <b>بلاغ محفوظ ما اتبعتش</b>
          <span>{f.error}</span>
          <button type="button" onClick={() => removeFromQueue(f.id).then(refresh)}>حذف</button>
        </div>
      ))}
      {sent && (
        <div className="osync osync--ok" role="status">
          <b>تم إرسال البلاغ المحفوظ</b>
          <span dir="ltr">{sent.code}</span>
          {sent.photoOk === false && <span>(الصورة ما اترفعتش)</span>}
          {sent.kind === 'sos'
            ? <Link to="/sos/track">متابعة</Link>
            : user && <Link to={`/track?code=${sent.code}`}>متابعة</Link>}
          <button type="button" onClick={() => setSent(null)} aria-label="إغلاق">×</button>
        </div>
      )}
      {installEvt && !standalone && (
        <button type="button" className="osync-install" onClick={install}>📲 ثبّت التطبيق على موبايلك</button>
      )}
    </>
  )
}
