import { useEffect, useState } from 'react'
import { fetchReportImageUrl, fetchResolutionImageUrl } from '../api'

// صورة بلاغ محمية: بتتحمّل بالتوكن وبتتعرض، والضغط عليها بيفتحها كبيرة
export default function AuthImage({ reportId, kind = 'report', alt = kind === 'resolution' ? 'صورة إثبات الحل' : 'صورة البلاغ' }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let alive = true
    let made = null
    const fetchUrl = kind === 'resolution' ? fetchResolutionImageUrl : fetchReportImageUrl
    setUrl(null)
    setFailed(false)
    fetchUrl(reportId)
      .then((u) => { made = u; if (alive) setUrl(u); else URL.revokeObjectURL(u) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false; if (made) URL.revokeObjectURL(made) }
  }, [reportId, kind])

  if (failed) return <p className="meta">تعذر تحميل الصورة.</p>
  if (!url) return <p className="meta">جاري تحميل الصورة...</p>
  return (
    <a href={url} target="_blank" rel="noreferrer" title="اضغط لفتح الصورة كبيرة">
      <img src={url} alt={alt} style={{ maxWidth: '100%', maxHeight: 360, borderRadius: 12, border: '1px solid #d5dbe6', display: 'block' }} />
    </a>
  )
}