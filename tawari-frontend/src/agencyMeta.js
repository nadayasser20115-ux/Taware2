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
  { key: 'medical', img: medical, match: /اسعاف|طبي/ },
  { key: 'gas', img: gas, match: /غاز/ },
  { key: 'electricity', img: electricity, match: /كهرب/ },
  { key: 'water', img: water, match: /مياه|ماء/ },
  { key: 'traffic', img: traffic, match: /مرور/ },
  { key: 'police', img: police, match: /شرط/ },
  { key: 'fire', img: fire, match: /مطاف|حريق|اطفاء/, flip: true },
  { key: 'council', img: council, match: /مجلس|مدين/ },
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
