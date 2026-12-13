// أيقونات الجهات الموجودة في صفحة الخدمات (نفس الصور، من غير صور جديدة)
import medical from './assets/services-medical.png'
import gas from './assets/services-gas.png'
import electricity from './assets/services-electricity.png'
import water from './assets/services-water.png'
import traffic from './assets/services-traffic.png'
import police from './assets/services-police.png'
import fire from './assets/services-fire.png'
import council from './assets/services-council.png'

export const AGENCY_META = [
  { key: 'medical', color: '#ef4444', img: medical, match: /اسعاف|طبي/ },
  { key: 'gas', color: '#eab308', img: gas, match: /غاز/ },
  { key: 'electricity', color: '#3b82f6', img: electricity, match: /كهرب/ },
  { key: 'water', color: '#06b6d4', img: water, match: /مياه|ماء/ },
  { key: 'traffic', color: '#22c55e', img: traffic, match: /مرور/ },
  { key: 'police', color: '#8b5cf6', img: police, match: /شرط/ },
  { key: 'fire', color: '#f97316', img: fire, match: /مطاف|حريق|اطفاء/, flip: true },
  { key: 'council', color: '#ec4899', img: council, match: /مجلس|مدين/ },
]

const normalize = (s) => String(s || '').replace(/[أإآ]/g, 'ا')

export function metaForAgency(agency) {
  if (!agency) return null
  const names = Object.entries(agency)
    .filter(([k, v]) => k.startsWith('name') && typeof v === 'string')
    .map(([, v]) => normalize(v))
    .join(' ')
  return AGENCY_META.find((m) => m.match.test(names)) || null
}

// ألوان احتياطية لو اسم الجهة ما اتطابقش مع أي نوع معروف
export const FALLBACK_COLORS = ['#94a3b8', '#a3e635', '#fb7185', '#2dd4bf']
