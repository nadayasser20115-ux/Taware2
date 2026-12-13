// طابور البلاغات المحفوظة لما النت يقطع (IndexedDB — من غير مكتبات)
// البلاغ بيتحفظ على الجهاز بنفس idempotency_key، فلو اتبعت مرتين السيرفر مش هيكرره.
// ملحوظة: البلاغ ما بيوصلش للجهة غير بعد ما يتبعت فعلاً (لما الموقع يتفتح والنت شغّال).
import { api, uploadReportImage } from './api'
import { saveLastSos } from './sosRules'

const DB_NAME = 'tawari-offline'
const STORE_NAME = 'queue'

function openDb() {
  return new Promise((resolve, reject) => {
    if (!('indexedDB' in window)) return reject(new Error('التخزين المحلي غير متاح'))
    const req = indexedDB.open(DB_NAME, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE_NAME, { keyPath: 'id' })
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}
async function tx(mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE_NAME, mode)
    const store = t.objectStore(STORE_NAME)
    let out
    Promise.resolve(fn(store)).then((v) => { out = v }).catch(reject)
    t.oncomplete = () => { db.close(); resolve(out) }
    t.onerror = () => { db.close(); reject(t.error) }
    t.onabort = () => { db.close(); reject(t.error) }
  })
}
const wrap = (req) => new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error) })

export const idbStore = {
  list: () => tx('readonly', (s) => wrap(s.getAll())),
  put: (item) => tx('readwrite', (s) => wrap(s.put(item))),
  remove: (id) => tx('readwrite', (s) => wrap(s.delete(id))),
}

const notify = () => window.dispatchEvent(new Event('tawari:queue'))

// item: { id (idempotency key), kind: 'report'|'sos', path, body, photo: Blob|null, userId }
export async function enqueue(item, store = idbStore) {
  await store.put({ ...item, createdAt: Date.now(), failed: false })
  notify()
}
export const listQueue = (store = idbStore) => store.list()
export async function removeFromQueue(id, store = idbStore) {
  await store.remove(id)
  notify()
}

const defaultSend = {
  post: (path, body, opts) => api(path, { method: 'POST', body, ...opts }),
  photo: uploadReportImage,
}

let flushing = false

// بيبعت اللي في الطابور. البلاغ العادي بيتبعت بس لنفس المستخدم اللي حفظه، وSOS ممكن من أي جلسة.
export async function flushQueue({ userId = null, store = idbStore, send = defaultSend } = {}) {
  const out = { sent: [], failed: [], needLogin: false }
  if (flushing) return out
  flushing = true
  try {
    const items = (await store.list())
      .filter((i) => !i.failed && (i.kind === 'sos' || i.userId === userId))
      .sort((a, b) => a.createdAt - b.createdAt)

    for (const it of items) {
      if (it.kind === 'report' && !userId) { out.needLogin = true; continue }
      try {
        let data
        try {
          data = await send.post(it.path, it.body)
        } catch (e) {
          // SOS مفتوح للجميع: لو التوكن القديم هو السبب نجرّب من غيره
          if (it.kind === 'sos' && e.status === 401) data = await send.post(it.path, it.body, { auth: false })
          else throw e
        }
        let photoOk = null
        if (it.photo && data.report?.id) {
          try { await send.photo(data.report.id, it.photo); photoOk = true } catch { photoOk = false }
        }
        await store.remove(it.id)
        // SOS الجديد بيرجّع حادثة بكود مرجعي (SOS-…)، والبلاغ العادي بيرجّع كود البلاغ
        const code = data.incident?.ref_code || data.report?.tracking_code
        if (data.incident?.ref_code && it.body?.phone) saveLastSos({ code: data.incident.ref_code, phone: it.body.phone })
        out.sent.push({ code, kind: it.kind, photoOk })
      } catch (e) {
        if (e.network) break // لسه مفيش نت أو السيرفر واقف: نحاول بعدين
        if (e.status === 401) { out.needLogin = true; continue } // الجلسة خلصت: يسجّل دخول وتتبعت
        // رفض نهائي من السيرفر (بيانات غلط مثلًا): نعلّمه عشان المستخدم يشوفه ويحذفه
        await store.put({ ...it, failed: true, error: e.message })
        out.failed.push({ id: it.id, error: e.message })
      }
    }
  } finally {
    flushing = false
    notify()
  }
  return out
}
