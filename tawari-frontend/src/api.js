const KEY = 'tawari_token'
// عنوان الباك اند بعد النشر (VITE_API_URL). على جهازك بيفضل فاضي وبيشتغل عن طريق الـ proxy
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
export const getToken = () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY)
// remember = true: يفضل مسجّل دخول بعد قفل المتصفح، false: لحد ما تقفلي التبويب
export const setToken = (t, remember = true) => {
  localStorage.removeItem(KEY)
  sessionStorage.removeItem(KEY)
  if (t) (remember ? localStorage : sessionStorage).setItem(KEY, t)
  else {
    // تسجيل خروج: نمسح نسخة المستخدم المحفوظة للعمل بدون نت
    localStorage.removeItem('tawari_user')
    sessionStorage.removeItem('tawari_user')
  }
}

// خطأ انقطاع اتصال (مفيش نت أو السيرفر واقف) — عشان نفرّقه عن رفض السيرفر
const networkError = (msg) => Object.assign(new Error(msg), { network: true })

export async function api(path, { method = 'GET', body, auth = true } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const token = auth ? getToken() : null
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw networkError('تعذر الاتصال بالسيرفر، تأكد إنه شغّال')
  }
  let data = null
  try { data = await res.json() } catch { /* no body */ }
  if (!res.ok) {
    const err = new Error(data?.error || 'حصل خطأ، حاول تاني')
    err.status = res.status
    err.data = data
    // 502/503/504 أو خطأ سيرفر من غير JSON = السيرفر/البروكسي واقف (مش رفض من التطبيق): نتعامل معاه زي انقطاع النت
    if ((res.status >= 502 && res.status <= 504) || (!data && res.status >= 500)) err.network = true
    throw err
  }
  return data
}

export const STATUS_AR = {
  received: 'تم الاستلام',
  under_review: 'قيد المراجعة',
  in_progress: 'جاري التعامل',
  resolved: 'تم الحل',
  closed: 'مغلق',
  rejected: 'مرفوض',
  merged: 'تم دمجه',
  reopened: 'أُعيد فتحه',
}
export const PRIORITY_AR = { critical: 'حرجة', high: 'عالية', medium: 'متوسطة', low: 'منخفضة' }
export const TRANSITIONS = {
  received: ['under_review', 'in_progress', 'resolved', 'rejected'],
  under_review: ['in_progress', 'resolved', 'rejected'],
  in_progress: ['resolved', 'rejected'],
  reopened: ['under_review', 'in_progress', 'resolved', 'rejected'],
  resolved: ['closed'],
}

// رفع صورة بلاغ (blob من نوع image/jpeg أو image/png)
// بتتبعت JSON فيه الصورة base64 (نفس نوع باقي الطلبات، فمبيتعطلش في البروكسي زي الملفات الخام)
const blobToBase64 = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result).split(',')[1] || '')
  r.onerror = () => reject(new Error('تعذر قراءة الصورة'))
  r.readAsDataURL(blob)
})

// الرفع العام: path بعد /api (صورة البلاغ أو صورة إثبات الحل)
async function postImage(path, blob) {
  const headers = { 'Content-Type': 'application/json' }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const body = JSON.stringify({ mime: blob.type, data: await blobToBase64(blob) })
  const kb = Math.round(blob.size / 1024)
  let res
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      res = await fetch(`${API_BASE}/api${path}`, { method: 'POST', headers, body })
      break
    } catch {
      if (attempt === 1) throw networkError(`تعذر الاتصال بالسيرفر أثناء رفع الصورة (${kb} كيلوبايت)`)
      await new Promise((r) => setTimeout(r, 1200))
    }
  }
  if (!res.ok) {
    let data = null
    try { data = await res.json() } catch { /* no body */ }
    throw new Error(data?.error || `السيرفر رفض الصورة (كود ${res.status}، ${kb} كيلوبايت)`)
  }
}

export const uploadReportImage = (reportId, blob) => postImage(`/reports/${reportId}/image`, blob)
// الموظف: رفع صورة إثبات الحل
export const uploadResolutionImage = (reportId, blob) => postImage(`/staff/reports/${reportId}/resolution-photo`, blob)

// جلب صورة البلاغ كـ blob URL (الطلب محتاج Authorization فمينفعش src مباشر)
async function getImageUrl(path) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_BASE}/api${path}`, { headers })
  if (!res.ok) throw new Error('ما قدرناش نحمّل الصورة')
  return URL.createObjectURL(await res.blob())
}
export const fetchReportImageUrl = (reportId) => getImageUrl(`/reports/${reportId}/image`)
export const fetchResolutionImageUrl = (reportId) => getImageUrl(`/reports/${reportId}/resolution-image`)
