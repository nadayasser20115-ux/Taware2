// قواعد SOS في الواجهة. السيرفر (routes/sos.js) هو المرجع الفعلي في التوزيع،
// وده بس عشان نعرض للمواطن الجهات اللي هتتبلّغ قبل الإرسال.
export const PRIMARY_TYPES = [
  { id: 'ambulance', key: 'medical', title: 'إسعاف', sub: 'إصابات أو حالة طبية طارئة' },
  { id: 'fire', key: 'fire', title: 'مطافي', sub: 'حريق أو دخان أو خطر اشتعال' },
  { id: 'police', key: 'police', title: 'شرطة', sub: 'اعتداء أو تهديد أو جريمة' },
]

export const YES_NO = [
  { id: 'yes', label: 'نعم' },
  { id: 'no', label: 'لا' },
  { id: 'unknown', label: 'لا أعرف' },
]
export const YES_NO_AR = { yes: 'نعم', no: 'لا', unknown: 'لا أعرف' }

export const HAZARDS = [
  { id: 'gas_leak', label: 'تسرب غاز' },
  { id: 'fuel_leak', label: 'تسرب بنزين أو وقود' },
  { id: 'electrical', label: 'خطر كهربائي أو أسلاك مكشوفة' },
  { id: 'flammable', label: 'مواد قابلة للاشتعال' },
  { id: 'threat', label: 'تهديد أو اعتداء' },
  { id: 'road', label: 'إعاقة الطريق أو خطر مروري' },
  { id: 'none', label: 'لا يوجد خطر إضافي' },
  { id: 'unknown', label: 'لا أعرف' },
]
export const HAZARD_AR = Object.fromEntries(HAZARDS.map((h) => [h.id, h.label]))

export function dispatchKeys({ primary, injured, fire, hazards = [] }) {
  const main = PRIMARY_TYPES.find((t) => t.id === primary)
  const keys = new Set(main ? [main.key] : [])
  if (injured === 'yes') keys.add('medical')
  if (fire === 'yes') keys.add('fire')
  const h = new Set(hazards)
  if (h.has('gas_leak')) keys.add('gas')
  if (h.has('fuel_leak') || h.has('flammable')) keys.add('fire')
  if (h.has('electrical')) keys.add('electricity')
  if (h.has('threat')) keys.add('police')
  if (h.has('road')) keys.add('traffic')
  return [...keys]
}

// مراحل كل جهة في المتابعة
export const STAGES = [
  { id: 'sent', label: 'تم إرسال البلاغ' },
  { id: 'acknowledged', label: 'تم تأكيد استلام البلاغ' },
  { id: 'in_progress', label: 'جاري التعامل مع البلاغ' },
  { id: 'arrived', label: 'وصلت الجهة إلى الموقع' },
  { id: 'done', label: 'تم الانتهاء من التعامل مع الحالة' },
]

// آخر SOS اتبعت من الجهاز ده (عشان صفحة المتابعة تفتح لوحدها)
const LAST_KEY = 'tawari_sos_last'
export function saveLastSos(v) {
  try { localStorage.setItem(LAST_KEY, JSON.stringify(v)) } catch { /* التخزين غير متاح */ }
}
export function readLastSos() {
  try { return JSON.parse(localStorage.getItem(LAST_KEY) || 'null') } catch { return null }
}
