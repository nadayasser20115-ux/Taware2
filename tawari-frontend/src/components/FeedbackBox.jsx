import { useEffect, useState } from 'react'
import { api } from '../api'

export default function FeedbackBox({ report, onChanged }) {
  const [fb, setFb] = useState(null)
  const [stars, setStars] = useState(0)
  const [comment, setComment] = useState('')
  const [reason, setReason] = useState('')
  const [reopening, setReopening] = useState(false)
  const [msg, setMsg] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = () => api(`/feedback/${report.id}`).then(setFb).catch(() => setFb(null))
  useEffect(() => { load() }, [report.id, report.status]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!fb || !fb.is_owner) return null
  if (!fb.can_rate && !fb.can_reopen && !fb.rating) return null

  const run = async (fn, ok, after) => {
    setBusy(true)
    setMsg(null)
    try {
      await fn()
      setMsg({ text: ok })
      await load()
      after?.()
    } catch (e) {
      setMsg({ err: true, text: e.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="staff__box" style={{ marginTop: 20 }}>
      {msg && <div className={msg.err ? 'err' : 'ok'}>{msg.text}</div>}

      {fb.rating && (
        <p className="meta">تقييمك: {'★'.repeat(fb.rating.rating)}{'☆'.repeat(5 - fb.rating.rating)} {fb.rating.comment && `— ${fb.rating.comment}`}</p>
      )}

      {fb.can_rate && (
        <>
          <h3>قيّم الخدمة</h3>
          <div style={{ fontSize: 34, direction: 'ltr', textAlign: 'center' }}>
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" onClick={() => setStars(n)} aria-label={`${n}`} style={{ color: n <= stars ? '#f5a623' : '#cbd2de' }}>★</button>
            ))}
          </div>
          <label className="fld"><span>تعليق (اختياري)</span><input value={comment} onChange={(e) => setComment(e.target.value)} /></label>
          <button className="btn btn--sm" disabled={busy || !stars}
            onClick={() => run(() => api(`/feedback/${report.id}/rate`, { method: 'POST', body: { rating: stars, comment } }), 'شكراً على تقييمك')}>
            إرسال التقييم
          </button>
        </>
      )}

      {fb.can_reopen && (
        <div style={{ marginTop: fb.can_rate ? 16 : 0 }}>
          {!reopening ? (
            <button className="btn btn--sm btn--ghost" onClick={() => setReopening(true)}>المشكلة لسه موجودة؟ أعد فتح البلاغ</button>
          ) : (
            <>
              <label className="fld"><span>سبب إعادة الفتح</span><input value={reason} onChange={(e) => setReason(e.target.value)} /></label>
              <button className="btn btn--sm" disabled={busy || reason.trim().length < 3}
                onClick={() => run(() => api(`/feedback/${report.id}/reopen`, { method: 'POST', body: { reason } }), 'تمت إعادة فتح البلاغ', () => { setReopening(false); onChanged?.() })}>
                تأكيد إعادة الفتح
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}
