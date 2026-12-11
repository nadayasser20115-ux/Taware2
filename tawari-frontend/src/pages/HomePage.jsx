import { Link } from 'react-router-dom'
import heroImg from '../assets/hero.png'
import sirenIcon from '../assets/icon-siren.svg'
import shieldIcon from '../assets/about-shield.svg'
import fastIcon from '../assets/feature-fast.svg'
import locationIcon from '../assets/feature-location.svg'
import routeIcon from '../assets/feature-route.svg'
import trackIcon from '../assets/feature-track.svg'
import step1 from '../assets/step-1.svg'
import step2 from '../assets/step-2.svg'
import step3 from '../assets/step-3.svg'
import step4 from '../assets/step-4.svg'
import { useAuth } from '../auth'
import './HomePage.css'

const STATS = [
  { value: '8', label: 'خدمة متاحة' },
  { value: '4', label: 'خطوات بسيطة' },
  { value: '100%', label: 'متابعة وشفافية' },
]

const ABOUT_STEPS = [
  'اختيار نوع البلاغ',
  'إضافة التفاصيل والموقع',
  'إرسال البلاغ للجهة المختصة',
  'المتابعة حتى إتمام الخدمة',
]
const ARABIC_DIGITS = ['١', '٢', '٣', '٤']

const FEATURES = [
  { icon: fastIcon, title: 'إبلاغ سريع', text: 'أرسل بلاغك خلال دقائق بخطوات واضحة ومباشرة.' },
  { icon: locationIcon, title: 'تحديد دقيق للموقع', text: 'شارك موقع الحالة لتصل فرق الاستجابة إلى المكان الصحيح.' },
  { icon: routeIcon, title: 'توجيه للجهة المناسبة', text: 'نربط بلاغك تلقائياً بالجهة المسؤولة للتعامل معه.' },
  { icon: trackIcon, title: 'متابعة البلاغ', text: 'تابع حالة بلاغك لحظة بلحظة حتى إتمام التعامل.' },
]

const STEPS = [
  { icon: step1, title: 'اختر نوع الخدمة', text: 'حدد الجهة أو نوع الطوارئ المناسب.' },
  { icon: step2, title: 'أضف التفاصيل والموقع', text: 'صف المشكلة وحدد موقعها بدقة.' },
  { icon: step3, title: 'أرسل البلاغ', text: 'راجع البيانات ثم أرسلها للجهة المختصة.' },
  { icon: step4, title: 'تابع حالة البلاغ', text: 'استخدم رقم البلاغ لمتابعة آخر المستجدات.' },
]

export default function HomePage() {
  const { user } = useAuth()
  const cta =
    user?.role === 'agency_staff'
      ? { to: '/staff/reports', label: 'متابعة البلاغات' }
      : user?.role === 'admin'
        ? { to: '/admin', label: 'إدارة الجهات' }
        : { to: '/services', label: 'قدم بلاغ' }
  return (
    <main>
      {/* ===== الهيرو ===== */}
      <section className="hero">
        <img className="hero__bg" src={heroImg} alt="" />
        <div className="hero__overlay" />
        <div className="hero__content">
          <h1 className="hero__title">
            <img src={sirenIcon} alt="" width="66" height="60" />
            <span>طوارئ</span>
          </h1>

          <div className="hero__text">
            <p className="hero__lead">لأن كل ثانية تصنع فرقاً</p>
            <p className="hero__sub">
              أبلغ عن حالات الطوارئ، واحصل على تحديثات فورية،
              <br />
              وساهم في بناء مجتمع أكثر أماناً.
            </p>
          </div>

          <Link to={cta.to} className="hero__cta">
            {cta.label}
          </Link>
        </div>
      </section>

      {/* ===== عن المنصة ===== */}
      <section className="about">
        <div className="pill">عن المنصة</div>
        <div className="about__row">
          <div className="about__text">
            <h2>منصة موحّدة تربط المواطن بجهات الطوارئ</h2>
            <p>
              منصة «طوارئ» تساعدك على إرسال بلاغات الطوارئ والخدمات العامة بسرعة، وتوجيهها
              مباشرة إلى الجهة المختصة، مع إمكانية متابعة حالة البلاغ حتى إتمام التعامل معه.
            </p>
            <div className="about__stats">
              {STATS.map((s) => (
                <div className="about__stat" key={s.label}>
                  <strong>{s.value}</strong>
                  <span>{s.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="about__card" aria-hidden="true">
            <span className="about__ring about__ring--a" />
            <span className="about__ring about__ring--b" />
            <span className="about__badge">
              <img src={shieldIcon} alt="" width="32" height="32" />
            </span>
            <ul className="about__list">
              {ABOUT_STEPS.map((t, i) => (
                <li key={t}>
                  <span className="about__num">{ARABIC_DIGITS[i]}</span>
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      {/* ===== مزايا المنصة ===== */}
      <section className="features">
        <div className="pill">مزايا المنصة</div>
        <div className="features__head">
          <p>كل ما تحتاجه للإبلاغ والمتابعة في مكان واحد</p>
          <strong>مصممة لتكون سريعة وواضحة</strong>
        </div>
        <div className="features__grid">
          {FEATURES.map((f) => (
            <article className="feature" key={f.title}>
              <div className="feature__icon">
                <img src={f.icon} alt="" width="32" height="32" />
              </div>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </article>
          ))}
        </div>
      </section>

      {/* ===== كيف تعمل المنصة ===== */}
      <section className="how">
        <div className="pill pill--wide">كيف تعمل المنصة؟</div>
        <h2 className="how__title">أربع خطوات بسيطة</h2>
        <p className="how__sub">من البلاغ إلى المتابعة في دقائق</p>

        <div className="how__steps">
          <div className="how__line" />
          {STEPS.map((s, i) => (
            <article className="step" key={s.title}>
              <div className="step__circle">
                <span className="step__badge">{i + 1}</span>
                <img src={s.icon} alt="" width="48" height="48" />
              </div>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
