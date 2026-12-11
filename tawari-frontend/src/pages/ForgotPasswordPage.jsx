import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api'
import Icon from '../components/Icons'
import './Auth.css'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const close = () => navigate('/login')

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    const v = value.trim()
    const isEmail = v.includes('@')
    setBusy(true)
    try {
      await api('/support', {
        method: 'POST',
        body: {
          type: 'password_reset',
          ...(isEmail ? { email: v } : { phone: v }),
          subject: 'طلب استعادة كلمة المرور',
          message: `طلب استعادة كلمة المرور للحساب ${v}`,
        },
      })
      setSent(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="md-back" onMouseDown={(e) => e.target === e.currentTarget && close()}>
      <div className="md" role="dialog" aria-modal="true">
        <button type="button" className="md__x" onClick={close} aria-label="إغلاق"><Icon name="close" size={16} /></button>
        {sent ? (
          <div className="md-done">
            <div className="md-done__ic"><Icon name="check" size={34} color="#fff" stroke={3} /></div>
            <h2>تم إرسال طلبك</h2>
            <p className="md__sub">استلمنا طلبك، وهنتواصل معاك لمساعدتك في استعادة حسابك.</p>
            <Link to="/login" className="md-btn md-btn--red">حسنًا</Link>
          </div>
        ) : (
          <>
            <h2>استعادة كلمة المرور</h2>
            <p className="md__sub">اكتب بريدك الإلكتروني أو رقم موبايلك وسنرسل لك رابط الاستعادة.</p>
            {error && <div className="md-err">{error}</div>}
            <form onSubmit={submit}>
              <label className="md-fld">
                <span>البريد الإلكتروني أو رقم الموبايل</span>
                <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="ادخل بياناتك" required />
              </label>
              <div className="md-btns">
                <button className="md-btn md-btn--red" disabled={busy}>{busy ? 'لحظة...' : 'إرسال رابط الاستعادة'}</button>
                <button type="button" className="md-btn md-btn--line" onClick={close}>إلغاء</button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  )
}
