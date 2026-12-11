import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import Icon from '../components/Icons'
import Modal from '../components/Modal'
import { City } from './ContactPage'
import './Contact.css'

// غيّري الرقم ده لرقم الدعم الحقيقي
const SUPPORT_PHONE = '0100 000 0000'
const now = () => new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' })

export default function SupportPage() {
  const { user } = useAuth()
  const [msgs, setMsgs] = useState([{ from: 'bot', text: 'أهلاً بك! يسعدنا مساعدتك، كيف يمكننا خدمتك؟', at: 'الآن' }])
  const [text, setText] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState(false)
  const end = useRef(null)

  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [msgs])

  const send = async (e) => {
    e.preventDefault()
    const t = text.trim()
    if (t.length < 5) {
      setMsgs((m) => [...m, { from: 'err', text: 'اكتب رسالتك (5 حروف على الأقل)', at: now() }])
      return
    }
    setBusy(true)
    setMsgs((m) => [...m, { from: 'me', text: t, at: now() }])
    setText('')
    try {
      await api('/support', {
        method: 'POST',
        body: { type: 'technical', message: t, full_name: user?.full_name, phone: user?.phone || phone, email: user?.email },
      })
      setMsgs((m) => [...m, { from: 'bot', text: 'تم استلام رسالتك، وهيتواصل معك أحد المختصين في أقرب وقت.', at: now() }])
      setSent(true)
    } catch (err) {
      setMsgs((m) => [...m, { from: 'err', text: `ما اتبعتتش: ${err.message}`, at: now() }])
      setText(t)
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="ct">
      <section className="ct-hero">
        <div className="ct-hero__in">
          <div>
            <span className="ct-live">دعم متواصل على مدار اليوم</span>
            <h1 style={{ fontSize: 40 }}>الدعم والمحادثة</h1>
            <p style={{ fontSize: 16 }}>تواصل مع فريق الدعم وأرسل استفسارك مباشرة</p>
          </div>
          <Link to="/contact" className="ct-ghost" style={{ marginTop: 0 }}>العودة لأرقام الطوارئ <Icon name="chevronLeft" size={18} /></Link>
        </div>
        <City />
      </section>

      <div className="ct-wrap" style={{ maxWidth: 1240 }}>
        <div className="sp-head">
          <div><small>نستمع إليك</small><h2>كيف يمكننا مساعدتك؟</h2></div>
          <p>أرسل استفسارك لفريق الدعم، وسيتابع معك أحد المختصين</p>
        </div>

        <div className="sp">
          <aside className="sp-side">
            <span className="sp-side__ic"><Icon name="headset" size={26} /></span>
            <small>مساعدة مباشرة</small>
            <h3>الدعم الفني</h3>
            <p>نحن هنا لمساعدتك والإجابة عن استفساراتك.</p>
            <div className="sp-num"><small>رقم الدعم</small><strong>{SUPPORT_PHONE}</strong></div>
            <a className="ct-call" href={`tel:${SUPPORT_PHONE.replace(/\s/g, '')}`}><Icon name="phone" size={16} /> اتصل بالدعم</a>
            <span className="sp-on">متاح على مدار ٢٤ ساعة</span>
          </aside>

          <section className="sp-chat">
            <div className="sp-chat__h">
              <span><Icon name="headset" size={22} /></span>
              <div><b>محادثة الدعم الفني</b><small>متاحون الآن</small></div>
            </div>
            <div className="sp-msgs">
              <span className="sp-day">اليوم</span>
              {msgs.map((m, i) => (
                <div key={i} className={`sp-msg sp-msg--${m.from}`}>{m.text}<small>{m.at}</small></div>
              ))}
              <div ref={end} />
            </div>
            <form className="sp-form" onSubmit={send}>
              {!user && (
                <input className="sp-form__phone" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)}
                  placeholder="رقم موبايلك عشان نرد عليك (01xxxxxxxxx)" />
              )}
              <textarea value={text} maxLength={3000} onChange={(e) => setText(e.target.value)} placeholder="اكتب رسالتك هنا..."
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e) }} />
              <button disabled={busy || !text.trim()}>إرسال <Icon name="send" size={16} /></button>
            </form>
          </section>
        </div>
      </div>

      {sent && (
        <Modal onClose={() => setSent(false)} center>
          <div className="md-done__ic"><Icon name="check" size={34} color="#fff" stroke={3} /></div>
          <h2>تم إرسال رسالتك</h2>
          <p className="md__sub">سيرد عليك فريق الدعم الفني في أقرب وقت ممكن.</p>
          <button type="button" className="md-btn md-btn--red" style={{ width: '100%' }} onClick={() => setSent(false)}>حسنًا</button>
        </Modal>
      )}
    </main>
  )
}
