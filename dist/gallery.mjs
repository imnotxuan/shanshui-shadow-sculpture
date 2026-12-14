import {
  works, getWork, GLAZE_PRESETS,
  createCustomWork, rasterTextGlyph, isPictographic,
  tourQuat, quatToMat3, mulQuat, slerpQuat,
  quatFromAxisAngle, quatAngleDeg, sphericalAngles,
  projectBoxZonogon
} from './sculpture.mjs'
import { stageLayout, drawRoom, surface } from './studio.mjs'
import { createMetal } from './metal.mjs'

const get = id => document.getElementById(id)
const root = document.documentElement
const gallery = get('gallery'), stage = get('stage')
const range = get('angle'), play = get('play'), expand = get('expand')
const gauge = range.parentElement
const ticks = gauge.querySelector('.ticks'), readout = gauge.querySelector('output')
const worksNav = get('works'), stopsBox = get('stops')
const titleWrap = get('titleWrap'), titleEl = get('workTitle'), metaEl = get('workMeta'), sealGlyphs = get('sealGlyphs')
const composer = get('composer'), customForm = get('customForm'), customText = get('customText')
const glazePicker = get('glazePicker'), stylePicker = get('stylePicker')
const closeComposer = get('closeComposer'), composerMsg = get('composerMsg')
const shade = get('shade'), metal = get('metal')

let activeWork = getWork(works[0].id)
let customWork = null
let selectedGlaze = GLAZE_PRESETS[0].id
let selectedStyle = 'auto'
let renderer = createMetal(metal, activeWork)
if (!renderer) renderer = (await import('./software.mjs')).softwareMetal(metal, activeWork)

let s, shadow, frame, resizeFrame
let currentQ = activeWork.stops[0].q
let tourDeg = 0
let onTour = true
let motion = null
let stopButtons = []
let isComposing = false
const polyBuf = new Float64Array(12)
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)')

// 构建顶部五组内置作品 + 自定按钮
const workButtons = new Map()
for (const w of works) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.textContent = w.title
  btn.title = w.title + '（' + w.craft + '）'
  btn.onclick = () => {
    setComposerOpen(false)
    selectWork(w.id)
  }
  worksNav.append(btn)
  workButtons.set(w.id, btn)
}

const customBtn = document.createElement('button')
customBtn.type = 'button'
customBtn.id = 'customTrigger'
customBtn.className = 'custom-btn'
customBtn.setAttribute('aria-controls', 'composer')
customBtn.setAttribute('aria-expanded', 'false')
customBtn.title = '输入 2–4 个字实时生成纯刚体雕塑 (C)'
customBtn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>自定`
customBtn.onclick = () => setComposerOpen(composer.hidden)
worksNav.append(customBtn)
workButtons.set('custom', customBtn)

// 构建釉色选择器
const glazeButtons = new Map()
for (const g of GLAZE_PRESETS) {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.setAttribute('role', 'radio')
  btn.setAttribute('aria-label', g.name + '釉色')
  btn.setAttribute('aria-checked', String(g.id === selectedGlaze))
  btn.title = g.name
  const dot = document.createElement('span')
  dot.className = 'swatch'
  dot.style.setProperty('--sw', g.accent)
  btn.append(dot)
  btn.onclick = () => {
    selectedGlaze = g.id
    for (const [id, b] of glazeButtons) b.setAttribute('aria-checked', String(id === selectedGlaze))
    if (activeWork.id === 'custom' && customWork) {
      applyCustomText(customWork.title, false)
    }
  }
  glazePicker.append(btn)
  glazeButtons.set(g.id, btn)
}

const styleButtons = [...stylePicker.querySelectorAll('[data-style]')]
for (const btn of styleButtons) {
  btn.onclick = () => {
    selectedStyle = btn.dataset.style
    for (const b of styleButtons) b.setAttribute('aria-checked', String(b.dataset.style === selectedStyle))
    if (activeWork.id === 'custom' && customWork) {
      applyCustomText(customWork.title, false)
    }
  }
}

function setComposerMsg(text, isError = false) {
  composerMsg.textContent = text
  composerMsg.classList.toggle('error', isError)
}

function setComposerOpen(open) {
  composer.hidden = !open
  customBtn.setAttribute('aria-expanded', String(open))
  if (open) {
    setComposerMsg('')
    if (customWork && !customText.value) customText.value = customWork.title
    requestAnimationFrame(() => {
      customText.focus()
      customText.select()
    })
  }
}

closeComposer.onclick = () => setComposerOpen(false)

function splitGraphemes(raw) {
  const cleaned = raw.replace(/\s+/g, '')
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    const seg = new Intl.Segmenter('zh', { granularity: 'grapheme' })
    return Array.from(seg.segment(cleaned), item => item.segment)
  }
  return [...cleaned]
}

function applyCustomText(raw, closeAfter = true) {
  let chars = splitGraphemes(raw)
  if (chars.length < 2) {
    setComposerMsg('请至少输入 2 个字', true)
    customText.focus()
    return false
  }
  let note = ''
  if (chars.length > 4) {
    chars = chars.slice(0, 4)
    note = '纯刚体模式最多支持 4 个字，已取前 4 字'
  }
  const grids = []
  for (const ch of chars) {
    const g = rasterTextGlyph(ch, { style: selectedStyle })
    if (!g) {
      setComposerMsg(`无法识别字符“${ch}”，请更换常见汉字、字母或 Emoji`, true)
      customText.focus()
      return false
    }
    grids.push(g)
  }
  customWork = createCustomWork(chars, grids, { glazeId: selectedGlaze })
  customText.value = customWork.title
  setComposerMsg(note)
  activateWork(customWork)
  if (closeAfter && !note) setComposerOpen(false)
  return true
}

customText.addEventListener('compositionstart', () => { isComposing = true })
customText.addEventListener('compositionend', () => { isComposing = false })
customForm.addEventListener('submit', e => {
  e.preventDefault()
  if (isComposing) return
  applyCustomText(customText.value, true)
})
for (const btn of composer.querySelectorAll('[data-sample]')) {
  btn.onclick = () => {
    customText.value = btn.dataset.sample
    applyCustomText(btn.dataset.sample, true)
  }
}

function renderSeal(title) {
  const rawChars = splitGraphemes(title)
  const chars = rawChars.some(isPictographic) ? ['影', '象'] : rawChars
  const ns = 'http://www.w3.org/2000/svg'
  sealGlyphs.replaceChildren()
  const layout = []
  if (chars.length <= 2) {
    chars.forEach((ch, i) => layout.push({ ch, x: 12, y: [13.8, 25.4][i], size: 9.6 }))
  } else if (chars.length === 3) {
    chars.forEach((ch, i) => layout.push({ ch, x: 12, y: [11.5, 19.6, 27.6][i], size: 7.6 }))
  } else {
    const coords = [[16.2, 13.8], [16.2, 24.8], [7.8, 13.8], [7.8, 24.8]]
    chars.slice(0, 4).forEach((ch, i) => layout.push({ ch, x: coords[i][0], y: coords[i][1], size: 7.4 }))
  }
  for (const item of layout) {
    const t = document.createElementNS(ns, 'text')
    t.setAttribute('x', String(item.x))
    t.setAttribute('y', String(item.y))
    t.setAttribute('font-size', String(item.size))
    t.setAttribute('font-family', '"Songti SC","STSong","Noto Serif CJK SC",serif')
    t.setAttribute('font-weight', '600')
    t.textContent = item.ch
    sealGlyphs.append(t)
  }
}

function rebuildDial(work) {
  range.max = String(work.maxDegrees)
  const spans = Math.max(1, work.stops.length - 1)
  const ticksPerSpan = Math.max(10, Math.round(40 / spans))
  const totalTicks = spans * ticksPerSpan
  ticks.replaceChildren()
  const anchorSet = new Set(work.stops.map((_, i) => i * ticksPerSpan))
  const majorStep = ticksPerSpan % 2 === 0 ? ticksPerSpan / 2 : ticksPerSpan
  for (let i = 0; i <= totalTicks; i++) {
    const el = document.createElement('i')
    if (anchorSet.has(i)) el.className = 'anchor'
    else if (i % majorStep === 0 || (spans === 1 && i % 5 === 0)) el.className = 'major'
    ticks.append(el)
  }

  stopsBox.replaceChildren()
  stopButtons = work.stops.map((st, idx) => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = st.label
    btn.setAttribute('aria-label', '转到' + st.label)
    btn.setAttribute('aria-pressed', 'false')
    btn.style.setProperty('--at', (st.degrees / work.maxDegrees * 100) + '%')
    btn.onclick = () => turnToStop(idx)
    stopsBox.append(btn)
    return { btn, stop: st, idx }
  })
}

function applyTheme(work) {
  root.style.setProperty('--accent', work.theme.accent)
  root.style.setProperty('--accent-soft', work.theme.accentSoft)
  titleEl.textContent = work.title
  titleWrap.classList.toggle('long', splitGraphemes(work.title).length >= 4)
  metaEl.textContent = work.craft
  document.title = work.title + ' · 光影雕塑'
  const labels = work.stops.map(st => st.label).join('、')
  stage.setAttribute('aria-label',
    `晨光照在悬浮于白石台上方的纯刚体${work.craft}雕塑上，绕球心 360° 旋转时可在墙面投射出${labels}。`)
  renderSeal(work.title)
  for (const [id, btn] of workButtons) {
    if (id === work.id) btn.setAttribute('aria-current', 'true')
    else btn.removeAttribute('aria-current')
  }
}

function drawShadow(M) {
  shadow.clearRect(s.wx - s.height * 1.25, s.wy - s.height * 1.25, s.height * 2.5, s.height * 2.5)
  shadow.save()
  shadow.globalAlpha = 0.85
  shadow.beginPath()
  const blocks = activeWork.blocks
  for (let i = 0; i < blocks.length; i++) {
    projectBoxZonogon(blocks[i], M, polyBuf)
    shadow.moveTo(...s.wall(polyBuf[0], polyBuf[1]))
    shadow.lineTo(...s.wall(polyBuf[2], polyBuf[3]))
    shadow.lineTo(...s.wall(polyBuf[4], polyBuf[5]))
    shadow.lineTo(...s.wall(polyBuf[6], polyBuf[7]))
    shadow.lineTo(...s.wall(polyBuf[8], polyBuf[9]))
    shadow.lineTo(...s.wall(polyBuf[10], polyBuf[11]))
    shadow.closePath()
  }
  shadow.fillStyle = activeWork.theme.shadow
  shadow.fill()
  shadow.restore()
}

function paintQuat(q, pathDeg = null) {
  currentQ = q
  const M = quatToMat3(q)
  drawShadow(M)
  renderer.draw(s, M)

  let matchedStop = null
  for (const item of stopButtons) {
    const hit = quatAngleDeg(q, item.stop.q) < 2.2
    item.btn.setAttribute('aria-pressed', String(hit))
    if (hit) matchedStop = item.stop
  }

  if (pathDeg !== null) {
    onTour = true
    tourDeg = Math.max(0, Math.min(activeWork.maxDegrees, pathDeg))
    gauge.classList.remove('free')
    range.value = tourDeg
    gauge.style.setProperty('--pos', (tourDeg / activeWork.maxDegrees * 100) + '%')
    const text = Math.round(tourDeg) + '°'
    if (readout.value !== text) readout.value = text
    range.setAttribute('aria-valuetext', Math.round(tourDeg) + ' 度' + (matchedStop ? '，' + matchedStop.label : ''))
  } else if (matchedStop) {
    onTour = true
    tourDeg = matchedStop.degrees
    gauge.classList.remove('free')
    range.value = tourDeg
    gauge.style.setProperty('--pos', (tourDeg / activeWork.maxDegrees * 100) + '%')
    const text = Math.round(tourDeg) + '°'
    if (readout.value !== text) readout.value = text
    range.setAttribute('aria-valuetext', Math.round(tourDeg) + ' 度，' + matchedStop.label)
  } else {
    onTour = false
    gauge.classList.add('free')
    const { yaw, pitch } = sphericalAngles(M)
    const text = `偏航 ${yaw}° · 俯仰 ${pitch}°`
    if (readout.value !== text) readout.value = text
    range.setAttribute('aria-valuetext', text)
  }
}

function paintTour(deg) {
  const clamped = Math.max(0, Math.min(activeWork.maxDegrees, deg))
  paintQuat(tourQuat(activeWork, clamped), clamped)
}

function resize() {
  s = stageLayout(stage.clientWidth, stage.clientHeight, window.devicePixelRatio)
  drawRoom(stage, s, activeWork)
  shadow = surface(shade, s.w, s.h, s.scale)
  shade.style.filter = 'blur(' + Math.max(0.95, s.height * 0.0052) + 'px)'
  renderer.resize(s)
  paintQuat(currentQ, onTour ? tourDeg : null)
}

function activateWork(next) {
  stop()
  activeWork = next
  tourDeg = 0
  onTour = true
  currentQ = activeWork.stops[0].q
  applyTheme(activeWork)
  rebuildDial(activeWork)
  renderer.setWork(activeWork)
  if (s) {
    drawRoom(stage, s, activeWork)
    paintTour(0)
  }
}

function selectWork(id) {
  const next = getWork(id)
  if (next.id === activeWork.id && stopButtons.length) return
  activateWork(next)
}

applyTheme(activeWork)
rebuildDial(activeWork)
resize()

window.addEventListener('resize', () => {
  cancelAnimationFrame(resizeFrame)
  resizeFrame = requestAnimationFrame(resize)
})
metal.addEventListener('webglcontextlost', e => e.preventDefault())
metal.addEventListener('webglcontextrestored', () => {
  renderer = createMetal(metal, activeWork)
  renderer.resize(s)
  paintQuat(currentQ, onTour ? tourDeg : null)
})

function setPlaying(state) {
  play.setAttribute('aria-pressed', String(state))
  const text = state ? '暂停旋转' : '自动旋转'
  play.querySelector('.action').textContent = text
  play.setAttribute('aria-label', text)
  play.title = text + ' (空格)'
}

function stop() {
  cancelAnimationFrame(frame)
  motion = null
  setPlaying(false)
}

function nearestStopIdx() {
  let best = 0, bestAng = Infinity
  for (let i = 0; i < activeWork.stops.length; i++) {
    const a = quatAngleDeg(currentQ, activeWork.stops[i].q)
    if (a < bestAng) { bestAng = a; best = i }
  }
  return best
}

function animate(time) {
  if (time < motion.begin) { frame = requestAnimationFrame(animate); return }
  const t = Math.min(1, (time - motion.begin) / motion.duration)
  const eased = 0.5 - 0.5 * Math.cos(Math.PI * t)
  if (motion.kind === 'tour') {
    paintTour(motion.fromDeg + (motion.toDeg - motion.fromDeg) * eased)
  } else {
    const q = slerpQuat(motion.fromQ, motion.toQ, eased)
    paintQuat(q, t === 1 ? motion.targetDeg : null)
  }
  if (t === 1) {
    if (!motion.repeat) { stop(); return }
    const count = activeWork.stops.length
    const nextIdx = (motion.stopIdx + 1) % count
    const fromStop = activeWork.stops[motion.stopIdx]
    const toStop = activeWork.stops[nextIdx]
    const ang = quatAngleDeg(fromStop.q, toStop.q)
    const duration = Math.max(1400, (ang / 90) * 3800)
    // 相邻两字直接走巡游轨，首尾闭环走球面最短 SLERP 回到首字
    if (nextIdx === motion.stopIdx + 1) {
      motion = {
        kind: 'tour', fromDeg: fromStop.degrees, toDeg: toStop.degrees,
        stopIdx: nextIdx, begin: time + 1950, duration, repeat: true
      }
    } else {
      motion = {
        kind: 'slerp', fromQ: fromStop.q, toQ: toStop.q, targetDeg: toStop.degrees,
        stopIdx: nextIdx, begin: time + 1950, duration, repeat: true
      }
    }
  }
  frame = requestAnimationFrame(animate)
}

function turnToStop(stopIdx, repeat = false) {
  stop()
  const target = activeWork.stops[stopIdx]
  const ang = quatAngleDeg(currentQ, target.q)
  if (!repeat && (ang < 0.25 || reduceMotion.matches)) {
    return paintQuat(target.q, target.degrees)
  }
  const duration = repeat
    ? Math.max(900, (ang / 90) * 3800)
    : 260 + Math.min(ang / 90, 2) * 950
  if (onTour && Math.abs(target.degrees - tourDeg) <= 90.5) {
    motion = {
      kind: 'tour', fromDeg: tourDeg, toDeg: target.degrees,
      stopIdx, begin: performance.now(), duration, repeat
    }
  } else {
    motion = {
      kind: 'slerp', fromQ: currentQ, toQ: target.q, targetDeg: target.degrees,
      stopIdx, begin: performance.now(), duration, repeat
    }
  }
  setPlaying(repeat)
  frame = requestAnimationFrame(animate)
}

function togglePlay() {
  if (motion?.repeat) stop()
  else {
    const cur = nearestStopIdx()
    const nextIdx = (cur + 1) % activeWork.stops.length
    turnToStop(nextIdx, true)
  }
}

play.onclick = togglePlay
range.addEventListener('pointerdown', stop)
range.addEventListener('input', () => {
  stop()
  paintTour(Number(range.value))
})

// 360° 绕球心自由轨迹球拖拽（任意方向水平/竖直旋转，Shift+拖动或滚轮微调面内倾角）
let drag
stage.addEventListener('pointerdown', e => {
  if (!e.isPrimary || e.button !== 0) return
  if (!composer.hidden) setComposerOpen(false)
  stop()
  stage.setPointerCapture(e.pointerId)
  drag = { id: e.pointerId, lastX: e.clientX, lastY: e.clientY }
})
stage.addEventListener('pointermove', e => {
  if (e.pointerId !== drag?.id) return
  const dx = e.clientX - drag.lastX
  const dy = e.clientY - drag.lastY
  drag.lastX = e.clientX
  drag.lastY = e.clientY
  if (dx === 0 && dy === 0) return
  const sens = Math.PI / Math.min(s.w * 0.56, s.height * 2.2)
  let nextQ
  if (e.shiftKey) {
    nextQ = mulQuat(quatFromAxisAngle(0, 0, 1, dx * sens), currentQ)
  } else {
    const qYaw = quatFromAxisAngle(0, 1, 0, dx * sens)
    const qPitch = quatFromAxisAngle(1, 0, 0, -dy * sens)
    nextQ = mulQuat(mulQuat(qPitch, qYaw), currentQ)
  }
  paintQuat(nextQ, null)
})
stage.addEventListener('lostpointercapture', e => {
  if (e.pointerId !== drag?.id) return
  drag = null
  // 松手时若球面姿态接近任意字形视角（10° 内），轻柔吸附对准
  let bestIdx = -1, bestAng = 10
  for (let i = 0; i < activeWork.stops.length; i++) {
    const ang = quatAngleDeg(currentQ, activeWork.stops[i].q)
    if (ang < bestAng) { bestAng = ang; bestIdx = i }
  }
  if (bestIdx >= 0) turnToStop(bestIdx)
})

stage.addEventListener('wheel', e => {
  if (!composer.hidden) return
  e.preventDefault()
  stop()
  const roll = (Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX) * 0.0022
  paintQuat(mulQuat(quatFromAxisAngle(0, 0, 1, roll), currentQ), null)
}, { passive: false })

let restTimer
function showControls() {
  gallery.classList.remove('resting')
  clearTimeout(restTimer)
  if (gallery.classList.contains('expanded')) restTimer = setTimeout(() => gallery.classList.add('resting'), 2600)
}
function fullState(active) {
  gallery.classList.toggle('expanded', active)
  expand.title = (active ? '退出全屏' : '进入全屏') + ' (F)'
  expand.setAttribute('aria-label', active ? '退出全屏' : '进入全屏')
  showControls()
}
async function fullscreen() {
  expand.blur()
  if (document.fullscreenElement) return document.exitFullscreen()
  if (gallery.classList.contains('expanded')) return fullState(false)
  if (!document.fullscreenEnabled) return fullState(true)
  try { await gallery.requestFullscreen() }
  catch (err) {
    if (err.name !== 'TypeError' && err.name !== 'NotAllowedError') throw err
    fullState(true)
  }
}
expand.onclick = fullscreen
document.addEventListener('fullscreenchange', () => fullState(!!document.fullscreenElement))
for (const event of ['pointermove', 'pointerdown', 'focusin']) gallery.addEventListener(event, showControls)

document.addEventListener('keydown', e => {
  if (e.ctrlKey || e.altKey || e.metaKey) return
  showControls()
  const typing = e.target instanceof Element && e.target.closest('input[type="text"], textarea')
  if (typing) {
    if (e.key === 'Escape') {
      e.preventDefault()
      setComposerOpen(false)
      customBtn.focus()
    }
    return
  }
  const stepRad = 4 * Math.PI / 180
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) togglePlay()
  } else if (e.code === 'KeyF' && !e.repeat) fullscreen()
  else if (e.code === 'KeyC' && !e.repeat) {
    e.preventDefault()
    setComposerOpen(composer.hidden)
  } else if (e.code === 'KeyR' && !e.repeat) {
    turnToStop(0)
  } else if (e.key === 'Escape') {
    if (!composer.hidden) setComposerOpen(false)
    else if (!document.fullscreenElement) fullState(false)
  } else if (e.key === 'Home' || e.key === 'End') {
    e.preventDefault()
    turnToStop(e.key === 'Home' ? 0 : activeWork.stops.length - 1)
  } else if (['ArrowLeft', 'ArrowRight'].includes(e.key)) {
    e.preventDefault()
    if (e.shiftKey) {
      const n = activeWork.stops.length
      const next = (nearestStopIdx() + (e.key === 'ArrowRight' ? 1 : n - 1)) % n
      turnToStop(next)
    } else {
      stop()
      const dir = e.key === 'ArrowRight' ? 1 : -1
      paintQuat(mulQuat(quatFromAxisAngle(0, 1, 0, dir * stepRad), currentQ), null)
    }
  } else if (['ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault()
    stop()
    const dir = e.key === 'ArrowUp' ? 1 : -1
    paintQuat(mulQuat(quatFromAxisAngle(1, 0, 0, dir * stepRad), currentQ), null)
  } else if (e.code === 'KeyQ' || e.code === 'KeyE') {
    e.preventDefault()
    stop()
    const dir = e.code === 'KeyE' ? 1 : -1
    paintQuat(mulQuat(quatFromAxisAngle(0, 0, 1, dir * stepRad), currentQ), null)
  } else if (/^[1-9]$/.test(e.key)) {
    const idx = Number(e.key) - 1
    if (idx < works.length) {
      setComposerOpen(false)
      selectWork(works[idx].id)
    }
  }
})
