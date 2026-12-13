import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import './HeatMap.css'

// إضافة leaflet.heat بتتعامل مع L كمتغير عام، فلازم نحطه قبل تحميلها (وبنحمّلها مرة واحدة بس)
let heatReady = null
const loadHeat = () => {
  if (!heatReady) {
    window.L = window.L || L
    heatReady = import('leaflet.heat')
  }
  return heatReady
}

const EGYPT_VIEW = { center: [26.8, 30.8], zoom: 6 }
// تدرّج الخريطة الحرارية الافتراضي (أقل ← أكثر)
const DEFAULT_GRADIENT = { 0.25: '#3b82f6', 0.5: '#22c55e', 0.72: '#facc15', 1: '#ef4444' }

const mixWhite = (hex, k) => {
  const n = parseInt(hex.slice(1), 16)
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v + (255 - v) * k))
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}
// لون واحد للجهة: الكثافة بتظهر بالشفافية، والنقاط الأكتر ازدحامًا بتفتح شوية
const gradientFor = (color) => (color ? { 0.2: color, 0.7: color, 1: mixWhite(color, 0.45) } : DEFAULT_GRADIENT)

// layers: [{ id, color (اختياري), points: [[lat, lng, weight 0..1], ...] }]
// fitKey: لما تتغير، الخريطة بتتزوّم على النقاط الجديدة (من غيرها بتفضل زي ما المستخدم حرّكها)
export default function HeatMap({ layers, fitKey, height = 340 }) {
  const box = useRef(null)
  const map = useRef(null)
  const heats = useRef([])
  const lastFit = useRef(null)

  useEffect(() => {
    const m = L.map(box.current, { center: EGYPT_VIEW.center, zoom: EGYPT_VIEW.zoom, minZoom: 5, worldCopyJump: false })
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 18,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
    }).addTo(m)
    map.current = m
    return () => {
      m.remove()
      map.current = null
      heats.current = []
      lastFit.current = null
    }
  }, [])

  useEffect(() => {
    let alive = true
    loadHeat().then(() => {
      const m = map.current
      if (!alive || !m) return
      heats.current.forEach((h) => m.removeLayer(h))
      heats.current = []
      const all = []
      for (const ly of layers) {
        const pts = (ly.points || []).filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))
        if (!pts.length) continue
        all.push(...pts)
        const h = L.heatLayer(pts, { radius: 26, blur: 20, max: 1.4, maxZoom: 5, minOpacity: 0.35, gradient: gradientFor(ly.color) })
        h.addTo(m)
        heats.current.push(h)
      }
      if (lastFit.current !== fitKey) {
        lastFit.current = fitKey
        if (all.length === 1) m.setView([all[0][0], all[0][1]], 14)
        else if (all.length > 1) m.fitBounds(L.latLngBounds(all.map((p) => [p[0], p[1]])), { padding: [30, 30], maxZoom: 14 })
        else m.setView(EGYPT_VIEW.center, EGYPT_VIEW.zoom)
      }
    })
    return () => { alive = false }
  }, [layers, fitKey])

  return <div className="hm" ref={box} style={{ height }} />
}
