import { Link } from 'react-router-dom'
import pinIcon from '../assets/icon-pin.svg'
import './Footer.css'

const QUICK_LINKS = [
  { to: '/', label: 'الرئيسية' },
  { to: '/', label: 'من نحن' },
  { to: '/', label: 'كيف تعمل المنصة' },
  { to: '/track', label: 'متابعة البلاغات' },
  { to: '/login', label: 'تسجيل دخول' },
]

const SERVICES = ['الإطفاء والإنقاذ', 'الطوارئ الطبية', 'الأمن والشرطة', 'طوارئ أخرى']

export default function Footer() {
  return (
    <footer className="footer">
      <div className="footer__brand">
        <div className="footer__brand-name">
          <img src={pinIcon} alt="" width="16" height="16" />
          <span>طوارئ</span>
        </div>
        <p>منصة موحدة للإبلاغ عن حالات الطوارئ وربط المواطنين بالجهات المختصة، معاً لمدينة أكثر أماناً.</p>
      </div>

      <div className="footer__col">
        <h3>روابط سريعة</h3>
        <ul>
          {QUICK_LINKS.map((l) => (
            <li key={l.label}>
              <Link to={l.to}>{l.label}</Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="footer__col">
        <h3>الخدمات</h3>
        <ul>
          {SERVICES.map((s) => (
            <li key={s}>
              <Link to="/services">{s}</Link>
            </li>
          ))}
        </ul>
      </div>

      <div className="footer__col">
        <h3>تواصل معنا</h3>
        <ul className="footer__contact">
          <li>
            <span className="footer__dot" />
            <span dir="ltr">+20 000 000 0000</span>
          </li>
          <li>
            <span className="footer__dot" />
            <span dir="ltr">support@tawari.example</span>
          </li>
          <li>
            <span className="footer__dot" />
            <span>جمهورية مصر العربية</span>
          </li>
          <li>
            <span className="footer__dot" />
            <span>متاح على مدار الساعة</span>
          </li>
        </ul>
      </div>

      <div className="footer__copy">© ٢٠٢٦ طوارئ. جميع الحقوق محفوظة.</div>
    </footer>
  )
}
