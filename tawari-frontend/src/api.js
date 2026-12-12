const KEY = 'tawari_token'
// عنوان الباك اند بعد النشر (VITE_API_URL). على جهازك بيفضل فاضي وبيشتغل عن طريق الـ proxy
export const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '')
export const getToken = () => localStorage.getItem(KEY) || sessionStorage.getItem(KEY)
// remember = true: يفضل مسجّل دخول بعد قفل المتصفح، false: لحد ما تقفلي التبويب
export const setToken = (t, remember = true) => {
  localStorage.removeItem(KEY)
  sessionStorage.removeItem(KEY)
  if (t) (remember ? localStorage : sessionStorage).setItem(KEY, t)
}

export async function api(path, { method = 'GET', body } = {}) {
  const headers = {}
  if (body) headers['Content-Type'] = 'application/json'
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined })
  } catch {
    throw new Error('تعذر الاتصال بالسيرفر، تأكد إنه شغّال')
  }
  let data = null
  try { data = await res.json() } catch { /* no body */ }
  if (!res.ok) {
    const err = new Error(data?.error || 'حصل خطأ، حاول تاني')
    err.status = res.status
    err.data = data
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
export async function uploadReportImage(reportId, blob) {
  const headers = { 'Content-Type': blob.type }
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  let res
  try {
    res = await fetch(`${API_BASE}/api/reports/${reportId}/image`, { method: 'POST', headers, body: blob })
  } catch {
    throw new Error('تعذر الاتصال بالسيرفر')
  }
  if (!res.ok) {
    let data = null
    try { data = await res.json() } catch { /* no body */ }
    throw new Error(data?.error || 'ما قدرناش نرفع الصورة')
  }
}

// جلب صورة البلاغ كـ blob URL (الطلب محتاج Authorization فمينفعش src مباشر)
export async function fetchReportImageUrl(reportId) {
  const headers = {}
  const token = getToken()
  if (token) headers.Authorization = `Bearer ${token}`
  const res = await fetch(`${API_BASE}/api/reports/${reportId}/image`, { headers })
  if (!res.ok) throw new Error('ما قدرناش نحمّل الصورة')
  return URL.createObjectURL(await res.blob())
}
