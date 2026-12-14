import { useState } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import Icon from '../components/Icons'
import './Auth.css'

const TYPES = [
  { id: 'citizen', title: 'مواطن', sub: 'للإبلاغ ومتابعة البلاغات', icon: 'user' },
  { id: 'staff', title: 'موظف جهة', sub: 'للجهات المختصة والاستجابة', icon: 'building' },
]

const HOTLINES = [
  { name: 'الشرطة', num: '122' },
  { name: 'الإسعاف', num: '123' },
  { name: 'الإطفاء', num: '180' },
]

function AccountType({ value, onChange }) {
  return (
    <div className="au-types" role="radiogroup" aria-label="نوع الحساب">
      {TYPES.map((t) => (
        <button
          type="button"
          key={t.id}
          role="radio"
          aria-checked={value === t.id}
          className={'au-type' + (value === t.id ? ' on' : '')}
          onClick={() => onChange(t.id)}
        >
          <span className="au-type__ic"><Icon name={t.icon} size={18} /></span>
          <span className="au-type__t">
            <b>{t.title}</b>
            <small>{t.sub}</small>
          </span>
          <span className="au-type__radio" />
        </button>
      ))}
    </div>
  )
}

function Field({ label, icon, children, half }) {
  return (
    <label className={'au-fld' + (half ? ' au-fld--half' : '')}>
      <span className="au-fld__l">{label}</span>
      <span className="au-fld__box">
        {icon && <Icon name={icon} size={17} className="au-fld__ic" />}
        {children}
      </span>
    </label>
  )
}

function PasswordInput({ value, onChange, placeholder, minLength }) {
  const [show, setShow] = useState(false)
  return (
    <>
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        minLength={minLength}
        dir="ltr"
        style={{ textAlign: 'right' }}
        required
      />
      <button type="button" className="au-eye" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء' : 'إظهار'}>
        <Icon name={show ? 'eyeOff' : 'eye'} size={17} />
      </button>
    </>
  )
}

export default function AuthPage({ mode = 'login' }) {
  const { login, register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [params] = useSearchParams()
  const isLogin = mode === 'login'

  const [type, setType] = useState(params.get('type') === 'staff' ? 'staff' : 'citizen')
  const [f, setF] = useState({
    full_name: '', email: '', phone: '', identifier: '', agency_code: '', password: '', confirm: '',
  })
  const [remember, setRemember] = useState(true)
  const [agree, setAgree] = useState(false)
  const [info, setInfo] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  
  const set = (k) => (e) => {
  setF({ ...f, [k]: e.target.value })
}
  
  
  const isStaff = type === 'staff'

  const submit = async (e) => {
    e.preventDefault()
    setError('')
    setInfo('')

    if (!isLogin) {
      if (f.password !== f.confirm) return setError('كلمتا المرور غير متطابقتين')
      if (!agree) return setError('لازم توافقي على الشروط والأحكام وسياسة الخصوصية')
    }

    setBusy(true)
    try {
      if (isLogin) {
        const u = await login(f.identifier.trim(), f.password, {
          remember,
          account_type: type,
          agency_code: isStaff ? f.agency_code.trim() : undefined,
        })
        navigate(location.state?.from || (u.role === 'agency_staff' ? '/staff' : u.role === 'admin' ? '/admin' : '/services'), { replace: true })
        return
      }

    
      
      if (isStaff) {
        await api('/auth/register-staff', {
          method: 'POST',
          body: {
            full_name: f.full_name,
            phone: f.phone,
            email: f.email,
            password: f.password,
            agency_code: f.agency_code,
            
          },
        })
        navigate('/login?type=staff', { replace: true, state: { notice: 'تم إنشاء الحساب، وهيتفعل بعد موافقة الإدارة. بعدها تقدر تسجّل دخول.' } })
        return
      }

      await register({ full_name: f.full_name, phone: f.phone, email: f.email, password: f.password })
      navigate(location.state?.from || '/services', { replace: true })
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const notice = location.state?.notice

  return (
    <main className="au">
      <Link to="/" className="au-back">
        <Icon name="arrowRight" size={16} /> العودة إلى الرئيسية
      </Link>

      <div className="au-shell">
        {/* اللوحة الغامقة (على اليمين في RTL) */}
        <aside className="au-panel">
          <div className="au-panel__txt">
            {isLogin ? (
              <h2>بلاغك يصل<br />الى الجهه المختصه<br /><em>بأسرع وقت</em></h2>
            ) : (
              <h2>حساب واحد،<br />لخدمات طوارئ<br /><em>أسرع وأكثر أماناً</em></h2>
            )}
            <p>{isLogin ? 'معا.... لمدينه اكثر امانا' : 'تابع بلاغاتك، واحصل على إشعارات فورية، واحتفظ بسجل كامل لحالات الطوارئ الخاصة بك.'}</p>
          </div>

          <div className="au-hot">
            {HOTLINES.map((h) => (
              <div key={h.num} className="au-hot__i">
                <span className="au-hot__ic"><Icon name="phone" size={15} /></span>
                <span><small>{h.name}</small><b>{h.num}</b></span>
              </div>
            ))}
          </div>

          {!isLogin && <div className="au-live">خدمات الطوارئ متاحة على مدار 24 ساعة</div>}
        </aside>

        {/* الفورم */}
        <section className="au-form">
          <h1>{isLogin ? 'مرحباً بك في نظام الطوارئ الذكي' : 'انضم إلى نظام الطوارئ الذكي'}</h1>
          <p className="au-sub">{isLogin ? 'سجّل الدخول للوصول إلى خدمات الطوارئ ومتابعة بلاغاتك' : 'أنشئ حسابك للوصول إلى خدمات الطوارئ ومتابعة بلاغاتك بسهولة.'}</p>

          <div className="au-label">نوع الحساب</div>
          <AccountType value={type} onChange={setType} />

          {(notice || info) && <div className="au-ok">{notice || info}</div>}
          {error && <div className="au-err">{error}</div>}

          <form onSubmit={submit}>
            {isLogin ? (
              <>
                <Field label="رقم الموبايل أو البريد الإلكتروني" icon="user">
                  <input value={f.identifier} onChange={set('identifier')} placeholder="ادخل رقم الموبايل او البريد الالكتروني" dir="ltr" style={{ textAlign: 'right' }} required />
                </Field>
                {isStaff && (
                  <Field label="كود الجهة" icon="building">
                    <input value={f.agency_code} onChange={set('agency_code')} placeholder="ادخل الكود الخاص بجهتك" dir="ltr" style={{ textAlign: 'right' }} required />
                  </Field>
                )}
                <Field label="كلمة المرور" icon="lock">
                  <PasswordInput value={f.password} onChange={set('password')} placeholder="ادخل كلمة المرور" />
                </Field>
                <div className="au-row">
                  <label className="au-check">
                    <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
                    <span>تذكرني</span>
                  </label>
                  <Link to="/forgot-password" className="au-link">نسيت كلمة المرور؟</Link>
                </div>
                <button className="au-submit" disabled={busy}>
                  {busy ? 'لحظة...' : <>تسجيل الدخول <Icon name="arrowLeft" size={16} /></>}
                </button>
                <p className="au-switch">ليس لديك حساب؟ <Link to={`/register${isStaff ? '?type=staff' : ''}`} state={location.state} className="au-red">إنشاء حساب جديد</Link></p>
              </>
            
              
            ) : (
              <>
                <Field label="الاسم بالكامل" icon="user">
                  <input value={f.full_name} onChange={set('full_name')} placeholder="أدخل اسمك كما هو في البطاقة" required />
                </Field>
                {isStaff ? (
                  <>
                    <Field label="البريد الالكتروني" icon="mail">
                      <input type="email" value={f.email} onChange={set('email')} placeholder="name@example.com" dir="ltr" style={{ textAlign: 'right' }} required />
                    </Field>
                    <div className="au-two">
                      <Field label="رقم الموبايل" icon="phone">
                        <input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="مثال: 01xxxxxxxxx" dir="ltr" style={{ textAlign: 'right' }} required />
                      </Field>
                      <Field label="كود الجهة" icon="building">
                        <input value={f.agency_code} onChange={set('agency_code')} placeholder="ادخل الكود الخاص بجهتك" dir="ltr" style={{ textAlign: 'right' }} required />
                      </Field>
                    </div>
                  </>
                ) : (
                  <div className="au-two">
                    <Field label="رقم الموبايل" icon="phone">
                      <input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="مثال: 01xxxxxxxxx" dir="ltr" style={{ textAlign: 'right' }} required />
                    </Field>
                    <Field label="البريد الالكتروني" icon="mail">
                      <input type="email" value={f.email} onChange={set('email')} placeholder="name@example.com" dir="ltr" style={{ textAlign: 'right' }} required />
                    </Field>
                  </div>
                )}
                <div className="au-two">
                  <Field label="كلمة المرور" icon="lock">
                    <PasswordInput value={f.password} onChange={set('password')} placeholder="8 أحرف على الأقل" minLength={8} />
                  </Field>
                  <Field label="تأكيد كلمة المرور" icon="lock">
                    <PasswordInput value={f.confirm} onChange={set('confirm')} placeholder="أعد إدخال كلمة المرور" minLength={8} />
                  </Field>
                </div>
                <p className="au-switch au-switch--start">لديك حساب بالفعل؟ <Link to={`/login${isStaff ? '?type=staff' : ''}`} state={location.state} className="au-link">تسجيل الدخول</Link></p>
                <label className="au-check au-agree">
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} />
                  <span>
                    أوافق على <Link to="/terms" target="_blank" className="au-red">الشروط والأحكام</Link> و<Link to="/terms" target="_blank" className="au-red">سياسة الخصوصية</Link>.
                  </span>
                </label>
                <button className="au-submit" disabled={busy}>
                  {busy ? 'لحظة...' : <>إنشاء الحساب <Icon name="arrowLeft" size={16} /></>}
                </button>
              </>
            )}
          </form>
        </section>
      </div>
    </main>
  )
}
