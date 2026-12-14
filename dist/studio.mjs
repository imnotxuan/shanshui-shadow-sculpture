import { randomSequence, size } from './sculpture.mjs'

export function surface(canvas, width, height, scale, x = 0, y = 0) {
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  Object.assign(canvas.style, { width: width + 'px', height: height + 'px', left: x + 'px', top: y + 'px' })
  const ctx = canvas.getContext('2d')
  ctx.scale(canvas.width / width, canvas.height / height)
  return ctx
}

// 以实物高度为单位。雕塑居中于世界原点，暖白哑光纸幕位于右侧并以 γ = β/2 微微迎向平行侧光：
// 在该倾角下平行光投落到纸幕上的横向比例 cos(γ)/cos(β-γ) ≡ 1.000，消除旧版 +30% 横向拉伸畸变。
export function stageLayout(w, h, pixelRatio = 1) {
  const ratio = w / h
  const vertical = Math.max(0, Math.min(1, (1.14 - ratio) / 0.65))
  const compact = w <= 620 && w < h
  const height = Math.min(h * 0.375, w * (0.258 + 0.118 * vertical))
  const cx = w * (0.295 - 0.012 * vertical)
  const cy = h * (0.486 + 0.082 * vertical) - (compact ? Math.max(24, 88 - 0.072 * h) : 0)
  const wx = w * (0.694 + 0.008 * vertical)
  const elevation = 1 - (1 - vertical) ** 2.35
  const beta = 0.62 - 0.22 * elevation
  const tilt = 0.095 + 0.34 * elevation
  const focal = height * 11.5
  const co = Math.cos(tilt), si = Math.sin(tilt)
  const distance = (wx - cx) / (Math.tan(beta) - (wx - cx) * co / focal)
  const tanHalfBeta = Math.tan(beta * 0.5)

  function camera(x, y, z) {
    const perspective = focal / (focal + y * si - z * co)
    return [cx + x * perspective, cy + (y * co + z * si) * perspective]
  }
  const unit = height / size
  const wall = (u, y) => camera(
    distance * Math.tan(beta) + u * unit,
    y * unit,
    -distance + u * unit * tanHalfBeta
  )
  const wy = wall(0, 0)[1]
  const baseY = cy + height * (0.71 + 0.09 * elevation)
  const horizon = Math.min(baseY - 0.03 * height, h * (0.742 - 0.048 * vertical))

  // 纸幕四角的真实三维透视坐标（略大于 120×120 投影域，留出柔和哑光纸边）
  const padU = size * (0.74 - 0.07 * vertical)
  const padV = size * (0.74 - 0.05 * vertical)
  const screenQuad = [
    wall(-padU, -padV),
    wall(padU, -padV),
    wall(padU, padV),
    wall(-padU, padV)
  ]

  return {
    w, h, cx, cy, wx, wy, beta, tilt, focal, camera, wall, unit, height, baseY, horizon, vertical,
    screenQuad,
    scale: Math.min(pixelRatio, 2, 2450 / Math.max(w, h))
  }
}

const clamp = x => Math.max(0, Math.min(1, x))
function stops(g, colors) {
  for (let i = 0; i < colors.length; i++) g.addColorStop(i / (colors.length - 1), colors[i])
  return g
}

function pool(ctx, x, y, rx, ry, colors, tilt = 0) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(tilt)
  ctx.scale(rx, ry)
  ctx.fillStyle = stops(ctx.createRadialGradient(0, 0, 0, 0, 0, 1), colors)
  ctx.fillRect(-1, -1, 2, 2)
  ctx.restore()
}

function noiseTable(random) {
  const data = Float32Array.from({ length: 65536 }, () => random() - 0.5)
  return (x, y) => {
    const a = (x | 0) & 255, b = (a + 1) & 255, j = ((y | 0) & 255) << 8, k = (j + 256) & 65535
    const fx = x % 1, fy = y % 1
    return (data[j + a] * (1 - fx) + data[j + b] * fx) * (1 - fy) + (data[k + a] * (1 - fx) + data[k + b] * fx) * fy
  }
}

// 克制的深灰展厅墙面与深石板地面：仅保留极柔和的左侧自然光衰减与微不可察的哑光颗粒，绝无杂乱纹理或抢眼眩光。
function charcoalGallery(ctx, s) {
  const { width: w, height: h } = ctx.canvas
  const random = randomSequence(37852)
  const n = noiseTable(random)
  const px = ctx.createImageData(w, h)
  const scale = w / s.w
  const horizon = s.horizon * scale
  const screenX = s.wx * scale
  const p = px.data

  for (let y = 0, k = 0; y < h; y++) {
    const above = y < horizon
    const yn = y / Math.max(1, h)
    const floorT = above ? 0 : (y - horizon) / Math.max(1, h - horizon)
    const crease = above ? 1 - 0.14 * Math.exp((y - horizon) / (h * 0.042)) : 1
    for (let x = 0; x < w; x++) {
      const xn = x / Math.max(1, w)
      const grain = (random() - 0.5) * 1.4 + n(x * 0.18, y * 0.18) * 0.9
      if (above) {
        // 左侧微弱侧光平缓过渡到右侧深灰背景，让暖白纸幕与灰绿釉陶瓷自然浮现
        const sideGrad = Math.exp(-1.55 * (xn - 0.14) ** 2 - 1.2 * (yn - 0.34) ** 2)
        const base = (27 + 10.5 * sideGrad - 4.5 * yn) * crease + grain
        p[k++] = clamp(base / 255) * 255
        p[k++] = clamp((base + 2.2) / 255) * 255
        p[k++] = clamp((base + 3.4) / 255) * 255
        p[k++] = 255
      } else {
        const dxPaper = (x - screenX) / Math.max(1, s.height * scale * 1.15)
        const paperBounce = 6.5 * Math.exp(-1.3 * dxPaper * dxPaper) * Math.exp(-floorT * 2.6)
        const base = 23.5 - 6.5 * floorT + paperBounce * 0.65 + grain * 0.9
        p[k++] = clamp((base + paperBounce * 0.35) / 255) * 255
        p[k++] = clamp((base + 1.5 + paperBounce * 0.25) / 255) * 255
        p[k++] = clamp((base + 2.4) / 255) * 255
        p[k++] = 255
      }
    }
  }
  ctx.putImageData(px, 0, 0)
}

// 暖白哑光纸幕（第一眼视觉主体）：严格对齐三维 wall() 投影平面，带纤细立框厚度与克制纸肌理。
function paperScreen(ctx, s, tint = [0.945, 0.925, 0.886]) {
  const [tl, tr, br, bl] = s.screenQuad
  const sw = Math.hypot(tr[0] - tl[0], tr[1] - tl[1])
  const thick = Math.max(3, Math.min(6, sw * 0.013))
  const [trc, tgc, tbc] = tint

  ctx.save()

  // 1. 纸幕背后投向深灰墙面的柔和建筑落影（方向与左前侧光一致，偏右下）
  ctx.save()
  ctx.shadowColor = 'rgba(4, 6, 7, 0.56)'
  ctx.shadowBlur = Math.max(18, sw * 0.085)
  ctx.shadowOffsetX = Math.max(10, sw * 0.036)
  ctx.shadowOffsetY = Math.max(8, sw * 0.028)
  ctx.beginPath()
  ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]); ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1])
  ctx.closePath()
  ctx.fillStyle = '#181a1c'
  ctx.fill()
  ctx.restore()

  // 2. 纸幕面向雕塑的左侧窄立边厚度（克制的深炭色哑光木框）
  ctx.beginPath()
  ctx.moveTo(tl[0] - thick, tl[1] + 1)
  ctx.lineTo(tl[0], tl[1])
  ctx.lineTo(bl[0], bl[1])
  ctx.lineTo(bl[0] - thick, bl[1] - 1)
  ctx.closePath()
  ctx.fillStyle = '#2d3133'
  ctx.fill()

  // 3. 暖白哑光纸面（柔和均匀的侧光过渡，无刺眼白斑光圈）
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]); ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1])
  ctx.closePath()
  ctx.clip()

  const r1 = Math.round(trc * 255), g1 = Math.round(tgc * 255), b1 = Math.round(tbc * 255)
  const r2 = Math.round(trc * 241), g2 = Math.round(tgc * 239), b2 = Math.round(tbc * 235)
  const grad = ctx.createLinearGradient(tl[0], tl[1], br[0], br[1])
  grad.addColorStop(0, `rgb(${r1}, ${g1}, ${b1})`)
  grad.addColorStop(0.55, `rgb(${Math.round((r1 + r2) * 0.5)}, ${Math.round((g1 + g2) * 0.5)}, ${Math.round((b1 + b2) * 0.5)})`)
  grad.addColorStop(1, `rgb(${r2}, ${g2}, ${b2})`)
  ctx.fillStyle = grad
  ctx.fillRect(Math.min(tl[0], bl[0]) - 2, Math.min(tl[1], tr[1]) - 2,
    Math.max(tr[0], br[0]) - Math.min(tl[0], bl[0]) + 4,
    Math.max(bl[1], br[1]) - Math.min(tl[1], tr[1]) + 4)

  // 极轻微的哑光棉纸纤维质感（极低不透明度，绝不干扰墨影边缘）
  const random = randomSequence(9104)
  const minX = Math.min(tl[0], bl[0]), maxX = Math.max(tr[0], br[0])
  const minY = Math.min(tl[1], tr[1]), maxY = Math.max(bl[1], br[1])
  const area = (maxX - minX) * (maxY - minY)
  const specks = Math.min(900, Math.floor(area * 0.0045))
  for (let i = 0; i < specks; i++) {
    const px = minX + random() * (maxX - minX)
    const py = minY + random() * (maxY - minY)
    const dark = random() > 0.45
    ctx.fillStyle = dark ? 'rgba(92, 84, 72, 0.028)' : 'rgba(255, 253, 248, 0.04)'
    ctx.fillRect(px, py, 1.2 + random() * 1.4, 0.9)
  }

  // 纸幕四边极淡的暗边收口，增强纸面立体贴合感
  ctx.strokeStyle = 'rgba(46, 42, 36, 0.14)'
  ctx.lineWidth = 1.2
  ctx.stroke()
  ctx.restore()

  // 4. 纤细的外缘暗框线（与深灰墙面清晰分层）
  ctx.beginPath()
  ctx.moveTo(tl[0], tl[1]); ctx.lineTo(tr[0], tr[1]); ctx.lineTo(br[0], br[1]); ctx.lineTo(bl[0], bl[1])
  ctx.closePath()
  ctx.strokeStyle = 'rgba(12, 14, 15, 0.62)'
  ctx.lineWidth = 1
  ctx.stroke()

  ctx.restore()
}

// 沉静深灰哑光石台：托住灰绿釉雕塑而不喧宾夺主，带微弱侧光倒角线与台面漫射影。
function podium(ctx, { cx, height, baseY, vertical }) {
  const radius = height * (0.58 - 0.09 * vertical)
  const tilt = 0.138 + 0.23 * vertical
  const depth = 0.125
  ctx.save()
  ctx.translate(cx, baseY)
  ctx.scale(radius, radius)

  // 台座落于深石板地面的沉稳环境影
  pool(ctx, 0.08, depth + 0.025, 1.42, tilt * 1.45, ['rgba(0,0,0,0.52)', 'rgba(0,0,0,0.18)', 'rgba(0,0,0,0)'])
  pool(ctx, -0.35, depth + 0.03, 1.25, tilt * 1.15, ['rgba(0,0,0,0.22)', 'rgba(0,0,0,0)'])

  const sideTone = ['#25292b', '#2d3234', '#222628', '#1a1d1f', '#171a1c', '#1c1f21']
  const rimTone = ['#3b4143', '#495052', '#353a3c', '#262a2c', '#212527', '#2b3032']

  function ellipse(r, y, fill) {
    ctx.beginPath()
    ctx.ellipse(0, y, r, tilt * r, 0, 0, Math.PI * 2)
    ctx.fillStyle = fill
    ctx.fill()
  }
  function cylinder(r, y, h, colors) {
    const g = stops(ctx.createLinearGradient(-r, 0, r, 0), colors)
    ellipse(r, y + h, g)
    ctx.fillStyle = g
    ctx.fillRect(-r, y, r * 2, h + 0.0002)
    ellipse(r, y, g)
  }

  cylinder(0.955, depth - 0.032, 0.030, ['#151819', '#1f2325', '#171a1b', '#121415'])
  cylinder(1, 0.008, depth - 0.040, sideTone)
  cylinder(0.998, 0, 0.009, rimTone)

  // 深灰哑光石台面 + 雕塑下方克制的漫射影
  ellipse(0.994, 0, stops(ctx.createLinearGradient(-1, -0.1, 0.9, 0.14),
    ['#303537', '#2b3032', '#262a2c', '#212527']))
  pool(ctx, 0.04, 0.0, 0.68, tilt * 0.74, ['rgba(8,10,11,0.44)', 'rgba(10,12,13,0.16)', 'rgba(10,12,13,0)'])

  // 极克制的内圈刻线与左前侧光边缘反光
  ctx.lineWidth = 0.003
  ctx.strokeStyle = 'rgba(232, 228, 220, 0.10)'
  ctx.beginPath(); ctx.ellipse(0, 0, 0.89, tilt * 0.89, 0, 0, Math.PI * 2); ctx.stroke()
  pool(ctx, -0.58, tilt * 0.68, 0.32, 0.018, ['rgba(236,232,224,0.16)', 'rgba(236,232,224,0)'], tilt * 0.72)
  ctx.restore()
}

export function drawRoom(container, s, work) {
  const { w, h, horizon, scale } = s
  const ctx = surface(container.querySelector('#room'), w, h, scale)
  charcoalGallery(ctx, s)

  // 墙面与地面之间的克制建筑交线
  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)'
  ctx.fillRect(0, horizon, w, 1)
  const base = ctx.createLinearGradient(0, horizon, 0, horizon + 12)
  ctx.fillStyle = stops(base, ['rgba(0, 0, 0, 0.22)', 'rgba(0, 0, 0, 0)'])
  ctx.fillRect(0, horizon, w, 12)

  paperScreen(ctx, s, work?.theme?.wallTint)
  podium(ctx, s)

  // 清空空气叠加层：收掉浮尘和眩光，保持展厅画面干净克制
  const airEl = container.querySelector('#air')
  if (airEl) {
    const air = surface(airEl, w, h, scale)
    air.clearRect(0, 0, w, h)
  }
}
