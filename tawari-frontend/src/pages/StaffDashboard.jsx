import { useEffect, useMemo, useState } from 'react'
import { api, STATUS_AR, PRIORITY_AR } from '../api'
import { useAuth } from '../auth'
import HeatMap from '../components/HeatMap'
import iconTrend from '../assets/dash-trend.svg'
import iconCalendar from '../assets/dash-calendar.svg'
import iconDown from '../assets/dash-down.svg'
import badgeRating from '../assets/dash-badge-rating.svg'
import badgeResolved from '../assets/dash-badge-resolved.svg'
import badgeProgress from '../assets/dash-badge-progress.svg'
import badgeNew from '../assets/dash-badge-new.svg'
import iconCategory from '../assets/dash-category-icon.svg'
import iconMap from '../assets/dash-map-icon.svg'
import mapGreen from '../assets/dash-map-green.svg'
import mapStreets from '../assets/dash-map-streets.svg'
import mapDensity from '../assets/dash-map-density.svg'
import mapPin from '../assets/dash-map-pin.svg'
import iconList from '../assets/dash-list-icon.svg'
import iconOpen from '../assets/dash-open.svg'
import './StaffDashboard.css'

const pad = (n) => String(n).padStart(2, '0')
const ymd = (d) => {
  const x = new Date(d)
  return `${x.getFullYear()}/${pad(x.getMonth() + 1)}/${pad(x.getDate())}`
}
const dm = (s) => {
  const [, m, d] = s.split('-')
  return `${Number(d)}/${Number(m)}`
}

const DONUT_COLORS = ['#4da3ff', '#ffa94d', '#3ddc84', '#a66bf0']
const STATUS_CHIP = {
  received: ['#3a506f', '#ffffff'],
  under_review: ['#6746a0', '#e7d8ff'],
  in_progress: ['#155b90', '#bde5ff'],
  resolved: ['#227049', '#d1ffe2'],
  closed: ['#227049', '#d1ffe2'],
  rejected: ['#8a2f3a', '#ffd7db'],
  reopened: ['#8a5a00', '#ffe9b8'],
}
const PRIORITY_CHIP = {
  critical: ['#e63946', '#ffffff'],
  high: ['#192c4a', '#ffffff'],
  medium: ['#f2c94c', '#172b4d'],
  low: ['#6bd992', '#172b4d'],
}

function Stat({ icon, value, label, delta, sub, big }) {
  return (
    <div className="sd__stat">
      {icon ? <img src={icon} alt="" className="sd__badge" /> : <span className="sd__badge sd__badge--total"><img src={iconList} alt="" /></span>}
      <strong style={big ? { fontSize: 32 } : undefined}>{value}</strong>
      <span>{label}</span>
      {sub ? <em className="none sub">{sub}</em> : <em className={delta ? (delta.up ? 'up' : 'down') : 'none'}>{delta ? delta.text : '—'}</em>}
    </div>
  )
}

function LineChart({ daily }) {
  const W = 501, H = 160
  const max = Math.max(5, ...daily.map((d) => d.n))
  const step = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500].find((s) => s * 3 >= max) || 1000
  const top = step * 3
  const n = daily.length
  const x = (i) => 5 + (n === 1 ? W / 2 : (i * W) / (n - 1))
  const y = (v) => 5 + H - (v / top) * H
  const pts = daily.map((d, i) => [x(i), y(d.n)])
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${x(n - 1).toFixed(1)},${5 + H} L${x(0).toFixed(1)},${5 + H} Z`
  const peak = daily.reduce((b, d, i) => (d.n > daily[b].n ? i : b), 0)
  const labelIdx = [0, 1, 2, 3, 4].map((k) => Math.round((k * (n - 1)) / 4))
  const tipX = Math.min(Math.max(pts[peak][0] - 48, 5), W - 90)

  return (
    <svg viewBox="0 0 570 190" className="sd__line" direction="ltr" role="img" aria-label="أداء الجهة خلال الشهر">
      <g transform="translate(58 0)">
        {[0, 1, 2, 3].map((k) => (
          <g key={k}>
            <line x1="5" x2={5 + W} y1={5 + (H / 3) * k} y2={5 + (H / 3) * k} stroke="#4a607f" opacity=".6" />
            <text x="-6" y={5 + (H / 3) * k + 5} textAnchor="end" fill="#fff" fontSize="14" fontWeight="600">{top - step * k}</text>
          </g>
        ))}
        {[0, 1, 2, 3, 4].map((k) => (
          <line key={k} y1="5" y2={5 + H} x1={5 + (W / 4) * k} x2={5 + (W / 4) * k} stroke="#4a607f" opacity=".5" />
        ))}
        <path d={area} fill="#4da3ff" opacity=".28" />
        <path d={line} fill="none" stroke="#80ccff" strokeWidth="2.2" strokeLinejoin="round" />
        {pts.map((p, i) => (n <= 31 || i === peak) && (
          <circle key={i} cx={p[0]} cy={p[1]} r={i === peak ? 5 : 2.6} fill="#fff" stroke="#80ccff" strokeWidth="1.5" />
        ))}
        {labelIdx.map((i, k) => (
          <text key={k} x={x(i)} y={5 + H + 22} textAnchor="middle" fill="#fff" fontSize="12">{dm(daily[i].day)}</text>
        ))}
        {daily[peak].n > 0 && (
          <g>
            <rect x={tipX} y={Math.max(pts[peak][1] - 46, -6)} width="96" height="34" rx="10" fill="#142b4b" stroke="#4a607f" />
            <text x={tipX + 48} y={Math.max(pts[peak][1] - 46, -6) + 23} textAnchor="middle" fill="#fff" fontSize="15" fontWeight="700">{daily[peak].n} بلاغ</text>
          </g>
        )}
      </g>
    </svg>
  )
}

function Donut({ items, total }) {
  const R = 74, C = 2 * Math.PI * R
  let acc = 0
  return (
    <div className="sd__donut">
      <svg viewBox="0 0 188 188" width="188" height="188">
        <circle cx="94" cy="94" r={R} fill="none" stroke="#35506f" strokeWidth="40" />
        {total > 0 && items.map((it, i) => {
          const len = (it.n / total) * C
          const el = (
            <circle key={it.name} cx="94" cy="94" r={R} fill="none" stroke={DONUT_COLORS[i % 4]} strokeWidth="40"
              strokeDasharray={`${Math.max(len - 1.5, 0)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 94 94)" />
          )
          acc += len
          return el
        })}
      </svg>
      <div className="sd__donut-c"><b>{total}</b><span>بلاغ</span></div>
    </div>
  )
}

function MapBox({ spots }) {
  const [zoom, setZoom] = useState(1)
  const pins = useMemo(() => {
    const pts = spots.filter((s) => Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude)))
    if (!pts.length) return []
    const lats = pts.map((p) => Number(p.latitude)), lngs = pts.map((p) => Number(p.longitude))
    const minLa = Math.min(...lats), maxLa = Math.max(...lats), minLo = Math.min(...lngs), maxLo = Math.max(...lngs)
    const sx = maxLo - minLo || 1, sy = maxLa - minLa || 1
    return pts.map((p) => ({
      code: p.tracking_code,
      left: maxLo === minLo ? 50 : 14 + ((Number(p.longitude) - minLo) / sx) * 72,
      top: maxLa === minLa ? 50 : 22 + ((maxLa - Number(p.latitude)) / sy) * 56,
    }))
  }, [spots])

  return (
    <div className="sd__map">
      <div className="sd__map-in" style={{ transform: `scale(${zoom})` }}>
        <img src={mapGreen} alt="" className="m1" />
        <img src={mapStreets} alt="" className="m2" />
        <img src={mapDensity} alt="" className="m1" />
        {pins.map((p, i) => (
          <img key={i} src={mapPin} alt="" title={p.code} className="sd__pin" style={{ left: `${p.left}%`, top: `${p.top}%` }} />
        ))}
      </div>
      <div className="sd__zoom">
        <button type="button" onClick={() => setZoom((z) => Math.min(z + 0.25, 2))}>+</button>
        <button type="button" onClick={() => setZoom((z) => Math.max(z - 0.25, 1))}>−</button>
      </div>
      {pins.length === 0 && <div className="sd__map-empty">لا توجد بلاغات في هذه الفترة</div>}
    </div>
  )
}

export default function StaffDashboard({ refreshKey, onOpen }) {
  const { agency } = useAuth()
  const [days, setDays] = useState(30)
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [heat, setHeat] = useState(null)

  useEffect(() => {
    let off = false
    api(`/staff/stats?days=${days}`)
      .then((d) => { if (!off) { setData(d); setError('') } })
      .catch((e) => { if (!off) setError(e.message) })
    return () => { off = true }
  }, [days, refreshKey])

  // الخريطة الحرارية لبلاغات الجهة (نفس فلتر الأيام)
  useEffect(() => {
    let off = false
    api(`/staff/heatmap?days=${days}`)
      .then((d) => { if (!off) setHeat(d) })
      .catch(() => { if (!off) setHeat({ days, total: 0, points: [], failed: true }) })
    return () => { off = true }
  }, [days, refreshKey])
  const heatLayers = useMemo(() => (heat ? [{ id: 'me', points: heat.points }] : []), [heat])

  const total = data ? data.types.reduce((s, t) => s + t.n, 0) : 0
  const legend = useMemo(() => {
    if (!data) return []
    const t = data.types
    if (t.length <= 4) return t
    const rest = t.slice(3).reduce((s, x) => s + x.n, 0)
    return [...t.slice(0, 3), { name: 'أخرى', n: rest }]
  }, [data])

    const rating = data?.rating
  const ratingDelta = rating && rating.avg != null && rating.prev != null
    ? { up: rating.avg - rating.prev >= 0, text: `${rating.avg - rating.prev >= 0 ? '↑ +' : '↓ '}${(rating.avg - rating.prev).toFixed(1)}` }
    : null

  return (
    <section className="sd">
      <div className="sd__head">
        <div className="sd__title">
          <img src={iconTrend} alt="" />
          <div>
            <h1>{agency ? `لوحة تحكم ${agency.name_ar}` : 'لوحة تحكم الجهة'}</h1>
            <p>نظرة عامة على البلاغات وأداء الجهة</p>
          </div>
        </div>
        <label className="sd__filter">
          <img src={iconCalendar} alt="" className="cal" />
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={7}>آخر 7 أيام</option>
            <option value={30}>آخر 30 يومًا</option>
            <option value={90}>آخر 90 يومًا</option>
          </select>
          <img src={iconDown} alt="" className="dn" />
        </label>
      </div>

      {error && <div className="err">{error}</div>}

      <div className="sd__stats">
        <Stat value={data?.overall.total ?? '—'} label="إجمالي البلاغات" sub={data ? `${data.window.total} خلال آخر ${days} يومًا` : ''} />
        <Stat icon={badgeNew} value={data?.overall.pending ?? '—'} label="بلاغات قيد الانتظار" sub={data ? `${data.window.pending} خلال آخر ${days} يومًا` : ''} />
        <Stat icon={badgeProgress} value={data?.overall.in_progress ?? '—'} label="بلاغات قيد التنفيذ" sub={data ? `${data.window.in_progress} خلال آخر ${days} يومًا` : ''} />
        <Stat icon={badgeResolved} value={data?.overall.resolved ?? '—'} label="بلاغات تم حلها" sub={data ? `${data.window.resolved} خلال آخر ${days} يومًا` : ''} />
        <Stat icon={badgeRating} big value={rating?.avg != null ? `${rating.avg.toFixed(1)} / 5` : '— / 5'} label="متوسط رضا المواطنين" delta={ratingDelta} />
      </div>

      <div className="sd__charts">
        <div className="sd__card">
          <div className="sd__ch"><img src={iconCategory} alt="" /><h2>توزيع البلاغات حسب النوع</h2></div>
          <div className="sd__donut-row">
            <Donut items={legend} total={total} />
            <ul className="sd__legend">
              {legend.length === 0 && <li className="muted">لا توجد بيانات</li>}
              {legend.map((t, i) => (
                <li key={t.name}>
                  <i style={{ background: DONUT_COLORS[i % 4] }} />
                  <span>{t.name}</span>
                  <b>{total ? Math.round((t.n / total) * 100) : 0}%</b>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="sd__card">
          <div className="sd__ch">
            <svg width="26" height="26" viewBox="0 0 26 26"><rect x="3" y="15" width="5" height="9" fill="#80ccff" /><rect x="11" y="9" width="5" height="15" fill="#80ccff" /><rect x="19" y="3" width="5" height="21" fill="#80ccff" /></svg>
            <h2>أداء الجهة خلال الشهر</h2>
          </div>
          {data ? <LineChart daily={data.daily} /> : <div className="sd__loading">جاري التحميل...</div>}
        </div>
      </div>

      <div className="sd__bottom">
        <div className="sd__card sd__card--table">
          <div className="sd__ch"><img src={iconList} alt="" /><h2>أحدث البلاغات</h2></div>
          <div className="sd__tablewrap">
            <table>
              <thead>
                <tr><th>رقم البلاغ</th><th>نوع البلاغ</th><th>الموقع</th><th>الحالة</th><th>الأولوية</th><th>التاريخ</th><th /></tr>
              </thead>
              <tbody>
                {data?.recent.length === 0 && <tr><td colSpan="7" className="muted">لا توجد بلاغات بعد</td></tr>}
                {data?.recent.map((r) => {
                  const s = STATUS_CHIP[r.status] || STATUS_CHIP.received
                  const p = PRIORITY_CHIP[r.priority_level] || PRIORITY_CHIP.low
                  return (
                    <tr key={r.id} onClick={() => onOpen?.(r.id)}>
                      <td dir="ltr"><b>{r.tracking_code}</b></td>
                      <td>{r.subtypes?.[0] || '—'}</td>
                      <td>{r.address_text || '—'}</td>
                      <td><span className="chip" style={{ background: s[0], color: s[1] }}>{STATUS_AR[r.status] || r.status}</span></td>
                      <td><span className="chip" style={{ background: p[0], color: p[1] }}>{PRIORITY_AR[r.priority_level] || '—'}</span></td>
                      <td>{ymd(r.created_at)}</td>
                      <td><img src={iconOpen} alt="" /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="sd__card">
          <div className="sd__ch"><img src={iconMap} alt="" /><h2>أهم المناطق في البلاغات</h2></div>
          <MapBox spots={data?.hotspots || []} />
        </div>
      </div>

      <div className="sd__card sd__card--wide">
        <div className="sd__hmhead">
          <div className="sd__ch"><img src={iconMap} alt="" /><h2>الخريطة الحرارية للبلاغات</h2></div>
        </div>
        <p className="sd__hmsub">المناطق الأكثر كثافة في البلاغات خلال آخر {days} يومًا، والبلاغات الأعلى أولوية بتظهر أقوى.</p>
        <div className="hm-wrap">
          <HeatMap layers={heatLayers} fitKey={heat ? `${days}:${heat.total}` : 'loading'} height={380} />
          {heat && heat.total === 0 && <div className="hm-empty">{heat.failed ? 'تعذّر تحميل بيانات الخريطة' : 'لا توجد بلاغات في هذه الفترة'}</div>}
        </div>
        <div className="hm-scale"><span>أقل كثافة</span><i /><span>أكثر كثافة</span>{heat && <span style={{ marginInlineStart: 'auto' }}>{heat.total} بلاغ على الخريطة</span>}</div>
      </div>
    </section>
  )
}
