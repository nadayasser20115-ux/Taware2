import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { api } from '../api'
import Icon from '../components/Icons'
import Modal from '../components/Modal'
import './Contact.css'

// لو الجهات ما اتحملتش من السيرفر نعرض أرقام التصميم
const FALLBACK = [
  { name_ar: 'المطافئ', hotline: '180' },
  { name_ar: 'الإسعاف', hotline: '123' },
  { name_ar: 'الشرطة والنجدة', hotline: '122' },
  { name_ar: 'الكهرباء', hotline: '121' },
  { name_ar: 'شرطة المرور', hotline: '128' },
  { name_ar: 'مجلس المدينة', hotline: '126' },
  { name_ar: 'طوارئ المياه', hotline: '125' },
  { name_ar: 'طوارئ الغاز الطبيعي', hotline: '129' },
]

const ICONS = [
  [/مطاف|حريق|حماية/, 'flame'], [/إسعاف|اسعاف|طب|صح/, 'ambulance'], [/مرور/, 'car'], [/شرط|نجدة|أمن/, 'shield'],
  [/كهرب/, 'bolt'], [/غاز/, 'flame'], [/مياه|ماء|صرف/, 'drop'], [/مجلس|محافظ|مدين|حي/, 'building'],
]
const iconFor = (name) => ICONS.find(([re]) => re.test(name || ''))?.[1] || 'phone'

export function City() {
  return (
    <svg className="ct-city" viewBox="0 0 1440 120" preserveAspectRatio="none" aria-hidden="true">
      <path fill="#fff" d="M0 120V70h60V40h50v30h40V55h70v-35h30v35h50V30h20v-20h20v20h20v90h40V60h60v30h50V45h30V20h40v25h50v40h40V50h60v40h40V35h20V15h40v20h20v85h40V65h70V40h40v25h50V30h30v-15h30v15h30v90h40V55h60v35h40V40h50v80z" />
    </svg>
  )
}

export default function ContactPage() {
  const [list, setList] = useState(null)
  const [call, setCall] = useState(null)

  const startCall = (a) => {
    setCall(a)
    // يفتح تطبيق الاتصال في الموبايل بعد ما النافذة تظهر
    setTimeout(() => { window.location.href = `tel:${a.hotline}` }, 700)
  }

  useEffect(() => {
    api('/agencies')
      .then((all) => setList(all.filter((a) => a.hotline).length ? all.filter((a) => a.hotline) : FALLBACK))
      .catch(() => setList(FALLBACK))
  }, [])

  return (
    <main className="ct">
      <section className="ct-hero">
        <div className="ct-hero__in">
          <div>
            <span className="ct-live">دعم متواصل على مدار اليوم</span>
            <h1>تواصل معنا</h1>
            <p>نحن هنا لمساعدتك على مدار 24 ساعة</p>
            <Link to="/support" className="ct-ghost">انتقل إلى الدعم الفني <Icon name="chevronLeft" size={18} /></Link>
          </div>
        </div>
        <City />
      </section>

      <div className="ct-wrap">
        {!list ? <p className="ct-state">جاري تحميل الأرقام...</p> : (
          <div className="ct-grid">
            {list.map((a) => (
              <div className="ct-card" key={a.id || a.name_ar}>
                <Icon name={iconFor(a.name_ar)} size={32} color="var(--color1)" />
                <span className="ct-card__div" />
                <div className="ct-card__t"><b>{a.name_ar}</b><strong>{a.hotline}</strong></div>
                <button type="button" className="ct-call" onClick={() => startCall(a)}>اتصل الآن <Icon name="phone" size={16} /></button>
              </div>
            ))}
          </div>
        )}

        <div className="ct-alert">
          <span className="ct-alert__ic"><Icon name="warn" size={23} /></span>
          <div>
            <b>تنبيه للحالات الطارئة</b>
            <span>في الحالات الطارئة، اتصل مباشرة برقم الجهة المختصة.</span>
          </div>
          <Link to="/support">الدعم الفني <Icon name="chevronLeft" size={17} /></Link>
        </div>
      </div>

      {call && (
        <Modal onClose={() => setCall(null)} center>
          <div className="md-ph"><Icon name="phone" size={32} color="#fff" /></div>
          <p className="md__sub" style={{ marginBottom: 2 }}>جاري الاتصال بـ</p>
          <h2>{call.name_ar}</h2>
          <div className="md-num">{call.hotline}</div>
          <button type="button" className="md-btn md-btn--red" style={{ width: '100%' }} onClick={() => setCall(null)}>إنهاء المكالمة</button>
        </Modal>
      )}
    </main>
  )
}
