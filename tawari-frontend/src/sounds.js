// أصوات التنبيه بتتولّد بالكود (WebAudio) — من غير ملفات صوت.
// المتصفح بيمنع الصوت لحد ما المستخدم يتفاعل مع الصفحة مرة (ضغطة/لمسة/كيبورد)، وبعدها بيشتغل طول الجلسة.
let ctx = null

export function getCtx() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    ctx = new AC()
  }
  return ctx
}

export const isAudioRunning = () => !!ctx && ctx.state === 'running'

export async function unlockAudio() {
  const c = getCtx()
  if (c && c.state !== 'running') {
    try {
      const p = c.resume() // لازم يتنادى جوه نفس حدث الضغطة، قبل أي await
      // نغمة صامتة جوه الضغطة: موبايلات (خصوصًا iOS) مش بتفتح الصوت من غيرها
      const s = c.createBufferSource()
      s.buffer = c.createBuffer(1, 1, 22050)
      s.connect(c.destination)
      s.start(0)
      // resume() خارج ضغطة ممكن يفضل معلّق لحد ما المستخدم يتفاعل، فمش بنستناه أكتر من لحظة
      await Promise.race([p, new Promise((r) => setTimeout(r, 300))])
    } catch { /* المتصفح لسه مانع */ }
  }
  return !!c && c.state === 'running'
}

function tone(c, { type = 'sine', f0, f1, start, dur, vol }) {
  const osc = c.createOscillator()
  const g = c.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(f0, start)
  if (f1) osc.frequency.linearRampToValueAtTime(f1, start + dur / 2)
  if (f1) osc.frequency.linearRampToValueAtTime(f0, start + dur)
  g.gain.setValueAtTime(0.0001, start)
  g.gain.exponentialRampToValueAtTime(vol, start + 0.03)
  g.gain.setValueAtTime(vol, start + dur - 0.06)
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur)
  osc.connect(g)
  g.connect(c.destination)
  osc.start(start)
  osc.stop(start + dur + 0.05)
}

const ready = () => {
  const c = getCtx()
  return c && c.state === 'running' ? c : null
}

// نغمة الإشعار العادي: نغمتين خفيفتين
export function playChime() {
  const c = ready()
  if (!c) return false
  const t = c.currentTime
  tone(c, { f0: 880, start: t, dur: 0.18, vol: 0.22 })
  tone(c, { f0: 1320, start: t + 0.17, dur: 0.3, vol: 0.22 })
  return true
}

// إنذار SOS: صفارة طالعة نازلة (حوالي ثانيتين) — بيتكرر من برّه لحد ما الإنذار يقف
export function playSiren() {
  const c = ready()
  if (!c) return false
  const t = c.currentTime
  tone(c, { type: 'sawtooth', f0: 620, f1: 1050, start: t, dur: 0.9, vol: 0.32 })
  tone(c, { type: 'sawtooth', f0: 620, f1: 1050, start: t + 0.95, dur: 0.9, vol: 0.32 })
  return true
}
