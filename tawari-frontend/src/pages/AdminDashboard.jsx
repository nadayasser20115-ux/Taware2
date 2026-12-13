import { useEffect, useMemo, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { api } from '../api'
import { useAuth } from '../auth'
import { FALLBACK_COLORS, metaForAgency } from '../agencyMeta'
import HeatMap from '../components/HeatMap'
import iconCalendar from '../assets/dash-calendar.svg'
import iconDown from '../assets/dash-down.svg'
import './Pages.css'
import './StaffDashboard.css'
import './AdminDashboard.css'

const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0)

export default function AdminDashboard() {
  const { user, loading } = useAuth()
  const navigate = useNavigate()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState('')
  const [days, setDays] = useState(30)
  const [heat, setHeat] = useState(null)
  const [hidden, setHidden] = useState([]) // جهات مخفية من الخريطة

  useEffect(() => {
    if (user?.role !== 'admin') return undefined
    let off = false
    const load = () =>
      api('/admin/stats')
        .then((d) => { if (!off) { setRows(d); setError('') } })
        .catch((e) => { if (!off) setError(e.message) })
    load()
    const t = setInterval(load, 30000)
    return () => { off = true; clearInterval(t) }
  }, [user])

  // الخريطة الحرارية المجمّعة: كل جهة بلون
  useEffect(() => {
    if (user?.role !== 'admin') return undefined
    let off = false
    api(`/admin/heatmap?days=${days}`)
      .then((d) => { if (!off) setHeat(d) })
      .catch(() => { if (!off) setHeat({ days, agencies: [], failed: true }) })
    return () => { off = true }
  }, [user, days])

  const heatAgencies = useMemo(
    () => (heat?.agencies || []).map((a, i) => ({ ...a, color: metaForAgency(a)?.color || FALLBACK_COLORS[i % FALLBACK_COLORS.length] })),
    [heat],
  )
  const heatLayers = useMemo(
    () => heatAgencies.filter((a) => !hidden.includes(a.id)).map((a) => ({ id: a.id, color: a.color, points: a.points })),
    [heatAgencies, hidden],
  )
  const heatTotal = heatAgencies.reduce((n, a) => n + (hidden.includes(a.id) ? 0 : a.total), 0)
  const toggleAgency = (id) => setHidden((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]))

  if (loading) return <main className="pg pg--dash" />
  if (!user) return <Navigate to="/login" state={{ from: '/admin/dashboard' }} replace />
  if (user.role !== 'admin') {
    return <main className="pg"><div className="pg__card"><h1>للإدارة فقط</h1></div></main>
  }

  return (
    <main className="pg pg--dash">
      <section className="sd">
        <div className="sd__head">
          <div className="sd__title">
            <div>
              <h1>لوحة تحكم الإدارة</h1>
              <p>إحصائيات البلاغات لكل الجهات</p>
            </div>
          </div>
        </div>
        {error && <div className="err">{error}</div>}

        {rows && (
          <div className="ad__sum">
            <div><b>{sum(rows, 'total')}</b><span>إجمالي البلاغات</span></div>
            <div><b>{sum(rows, 'pending')}</b><span>قيد الانتظار</span></div>
            <div><b>{sum(rows, 'in_progress')}</b><span>قيد التنفيذ</span></div>
            <div><b>{sum(rows, 'resolved')}</b><span>تم حلها</span></div>
          </div>
        )}

        {!rows && !error && <p className="muted">جاري التحميل...</p>}

        <div className="ad__grid">
          {rows?.map((r) => {
            const meta = metaForAgency(r)
            return (
              <button key={r.id} type="button" className="ad__card" onClick={() => navigate(`/admin?agency=${r.id}`)} title="عرض حسابات الجهة">
                <div className="ad__top">
                  {meta ? <img src={meta.img} alt="" style={meta.flip ? { transform: 'scaleX(-1)' } : undefined} /> : <span className="ad__noimg" />}
                  <h2>{r.name_ar}</h2>
                </div>
                <div className="ad__total"><b>{r.total}</b><span>إجمالي البلاغات المستلمة</span></div>
                <div className="ad__row">
                  <div className="ad__chip ad__chip--ok"><b>{r.resolved}</b><span>تم حلها</span></div>
                  <div className="ad__chip ad__chip--wait"><b>{r.pending}</b><span>قيد الانتظار</span></div>
                  <div className="ad__chip ad__chip--prog"><b>{r.in_progress}</b><span>قيد التنفيذ</span></div>
                </div>
              </button>
            )
          })}
        </div>

        <div className="sd__card sd__card--wide">
          <div className="sd__hmhead">
            <div className="sd__ch"><h2>الخريطة الحرارية لكل الجهات</h2></div>
            <label className="sd__filter">
              <img src={iconCalendar} alt="" className="cal" />
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                <option value={7}>آخر 7 أيام</option>
                <option value={30}>آخر 30 يومًا</option>
                <option value={90}>آخر 90 يومًا</option>
                <option value={365}>آخر سنة</option>
              </select>
              <img src={iconDown} alt="" className="dn" />
            </label>
          </div>
          <p className="sd__hmsub">كل جهة بلون مختلف، والمناطق الأقوى لونًا هي الأكثر بلاغات. اضغط على اسم الجهة لإظهارها أو إخفائها.</p>
          <div className="hm-wrap">
            <HeatMap layers={heatLayers} fitKey={heat ? `${days}:${heatAgencies.length}` : 'loading'} height={460} />
            {heat && heatTotal === 0 && <div className="hm-empty">{heat.failed ? 'تعذّر تحميل بيانات الخريطة' : 'لا توجد بلاغات في هذه الفترة'}</div>}
          </div>
          <div className="hm-legend">
            {heatAgencies.map((a) => (
              <button key={a.id} type="button" className={hidden.includes(a.id) ? 'off' : ''} onClick={() => toggleAgency(a.id)} title="إظهار / إخفاء الجهة">
                <i style={{ background: a.color }} />{a.name_ar}<b>{a.total}</b>
              </button>
            ))}
          </div>
        </div>
      </section>
    </main>
  )
}
