import Icon from './Icons'
import '../pages/Auth.css'

// نافذة غامقة زي Figma. children = المحتوى، onClose = زرار X والضغط برا النافذة
export default function Modal({ title, sub, onClose, wide, center, children }) {
  return (
    <div className="md-back" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className={'md' + (wide ? ' md--wide' : '') + (center ? ' md--center' : '')} role="dialog" aria-modal="true">
        {onClose && (
          <button type="button" className="md__x" onClick={onClose} aria-label="إغلاق"><Icon name="close" size={16} /></button>
        )}
        {title && <h2>{title}</h2>}
        {sub && <p className="md__sub">{sub}</p>}
        {children}
      </div>
    </div>
  )
}

// جاري إرسال بلاغك / جاري البحث عن البلاغ
export function LoadingModal({ title, sub }) {
  return (
    <div className="md-back">
      <div className="md md--center" role="status" aria-live="polite">
        <div className="md-spin" />
        <h2>{title}</h2>
        <p className="md__sub" style={{ marginBottom: 6 }}>{sub}</p>
      </div>
    </div>
  )
}
