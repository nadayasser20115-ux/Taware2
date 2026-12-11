import { useNavigate } from 'react-router-dom'
import Modal from '../components/Modal'

const ITEMS = [
  'تُستخدم منصة «طوارئ» للإبلاغ عن الحالات الحقيقية فقط، والإبلاغ الكاذب يعرّض الحساب للإيقاف.',
  'تُستخدم بياناتك وموقعك لتوجيه البلاغ للجهة المختصة ومتابعته فقط.',
  'تُحفظ بياناتك بشكل آمن ولا تُشارك مع أي طرف خارج الجهات المعنية بالبلاغ.',
  'يمكنك طلب تعديل بياناتك أو حذف حسابك في أي وقت من الملف الشخصي.',
  'قد يتم دمج البلاغات المتشابهة في نفس المنطقة في بلاغ واحد لتسريع الاستجابة.',
  'تحتفظ الإدارة بحق تعديل هذه الشروط، واستمرارك في استخدام المنصة يعني موافقتك عليها.',
]

export default function TermsPage() {
  const navigate = useNavigate()
  // لو اتفتحت في تبويب جديد (من التسجيل) مفيش رجوع، فنروح للرئيسية
  const done = () => (window.history.length > 1 ? navigate(-1) : navigate('/'))
  return (
    <Modal title="الشروط والأحكام وسياسة الخصوصية" onClose={done} wide>
      <ol className="md-terms" style={{ paddingTop: 10 }}>
        {ITEMS.map((t, i) => <li key={t}>{i + 1}. {t}</li>)}
      </ol>
      <button type="button" className="md-btn md-btn--red" style={{ width: '100%' }} onClick={done}>أوافق</button>
    </Modal>
  )
}
