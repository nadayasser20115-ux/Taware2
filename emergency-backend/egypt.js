// حدود مصر التقريبية (مضلّع مبسّط) — بيستخدم للتحقق إن موقع البلاغ جوه مصر.
// الإحداثيات بصيغة [خط الطول, خط العرض]. المضلّع فيه هامش صغير على السواحل
// عشان نقاط الـ GPS على الشاطئ ما تترفضش، ومبسّط عمدًا (مش حدود رسمية دقيقة).
const EGYPT_POLYGON = [
  [24.95, 31.70], [27.0, 31.65], [29.0, 31.05], [30.0, 31.45], [31.0, 31.75],
  [32.3, 31.50], [34.25, 31.40], [34.30, 31.28], [34.48, 30.87], [34.78, 30.00],
  [34.95, 29.49], [34.70, 28.50], [34.60, 27.90], [34.30, 27.65], [33.95, 27.15],
  [34.15, 26.75], [34.45, 26.10], [35.05, 25.07], [35.65, 23.95], [35.95, 23.90],
  [35.80, 23.10], [36.75, 22.20], [36.95, 22.00], [24.95, 22.00],
];

// مستطيل سريع قبل فحص المضلّع
const BOX = { minLat: 21.9, maxLat: 31.8, minLng: 24.9, maxLng: 37.0 };

const EGYPT_OUT_MSG = 'الموقع المحدد خارج حدود جمهورية مصر العربية. من فضلك اختر موقعًا داخل مصر.';

function isInEgypt(lat, lng) {
  lat = Number(lat);
  lng = Number(lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < BOX.minLat || lat > BOX.maxLat || lng < BOX.minLng || lng > BOX.maxLng) return false;
  // ray casting
  let inside = false;
  for (let i = 0, j = EGYPT_POLYGON.length - 1; i < EGYPT_POLYGON.length; j = i++) {
    const [xi, yi] = EGYPT_POLYGON[i];
    const [xj, yj] = EGYPT_POLYGON[j];
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

module.exports = { isInEgypt, EGYPT_OUT_MSG, EGYPT_POLYGON };
