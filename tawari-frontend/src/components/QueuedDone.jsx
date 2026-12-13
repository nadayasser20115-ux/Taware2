import { Link } from 'react-router-dom'
import Icon from './Icons'
import './OfflineSync.css'

// صفحة "البلاغ اتحفظ على جهازك" لما النت يكون مقطوع — بنوضّح بصراحة إنه لسه ما وصلش للجهة
export default function QueuedDone({ isSos }) {
  return (
    <main className="rf">
      <div className="rf__wrap rf__panel rf-done">
        <div className="rf-emblem rf-emblem--wait"><div><Icon name="clock" size={92} color="#fff" stroke={2.6} /></div></div>
        <h1>تم حفظ {isSos ? 'بلاغ SOS' : 'البلاغ'} على جهازك</h1>
        <p>الإنترنت مش متاح دلوقتي، فالبلاغ <b>لسه ما وصلش للجهة</b>. هيتبعت لوحده أول ما النت يرجع وإنتِ فاتح الموقع.</p>
        {isSos && (
          <div className="qd-hot">
            <b>الحالة خطيرة؟ اتصل مباشرة:</b>
            <a href="tel:123">إسعاف 123</a>
            <a href="tel:180">مطافي 180</a>
            <a href="tel:122">شرطة 122</a>
          </div>
        )}
        <div className="rf__actions rf__actions--center" style={{ marginTop: 18 }}>
          <Link to="/" className="rf-btn">العودة إلى الرئيسية <Icon name="home" size={28} /></Link>
        </div>
      </div>
    </main>
  )
}
