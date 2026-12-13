// بنصغّر الصورة قبل الرفع ونحوّلها JPEG، ونقلّل الجودة/المقاس تدريجيًا لحد ما تبقى أقل من ~500 كيلوبايت
// (أغلب السيرفرات والبروكسيات بتقفل الطلبات الكبيرة)
export function shrinkImage(dataUrl, targetBytes = 500 * 1024) {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => {
      const steps = [[1600, 0.82], [1400, 0.75], [1200, 0.7], [1024, 0.65], [900, 0.6], [720, 0.55]]
      const draw = (maxSide, q) => new Promise((res) => {
        const k = Math.min(1, maxSide / Math.max(img.width, img.height))
        const c = document.createElement('canvas')
        c.width = Math.max(1, Math.round(img.width * k))
        c.height = Math.max(1, Math.round(img.height * k))
        const ctx = c.getContext('2d')
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, c.width, c.height)
        ctx.drawImage(img, 0, 0, c.width, c.height)
        c.toBlob((b) => res(b), 'image/jpeg', q)
      })
      ;(async () => {
        let last = null
        for (const [side, q] of steps) {
          last = await draw(side, q)
          if (!last) return reject(new Error('تعذر تجهيز الصورة'))
          if (last.size <= targetBytes) break
        }
        resolve(last)
      })()
    }
    img.onerror = () => reject(new Error('الصورة غير صالحة'))
    img.src = dataUrl
  })
}

// ملف صورة → data URL (عشان shrinkImage)
export const fileToDataUrl = (f) => new Promise((res, rej) => {
  const r = new FileReader()
  r.onload = () => res(r.result)
  r.onerror = () => rej(new Error('تعذر قراءة الصورة'))
  r.readAsDataURL(f)
})
