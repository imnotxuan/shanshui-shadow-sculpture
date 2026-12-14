import { randomSequence, size } from './sculpture.mjs'

export function surface(canvas, width, height, scale, x = 0, y = 0) {
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)
  Object.assign(canvas.style, { width: width + 'px', height: height + 'px', left: x + 'px', top: y + 'px' })
  const ctx = canvas.getContext('2d')
  ctx.scale(canvas.width / width, canvas.height / height)
  return ctx
}

// 以实物高度为单位。墙面在世界坐标 z = -distance，正 z 朝向观众。
export function stageLayout(w, h, pixelRatio = 1) {
  const ratio = w / h
  const vertical = Math.max(0, Math.min(1, (1.14 - ratio) / 0.65))
  const compact = w <= 620 && w < h
  const height = Math.min(h * 0.378, w * (0.262 + 0.118 * vertical))
  const cx = w * (0.315 - 0.008 * vertical)
  const cy = h * (0.478 + 0.088 * vertical) - (compact ? Math.max(26, 90 - 0.075 * h) : 0)
  const wx = w * (0.692 + 0.006 * vertical)
  const elevation = 1 - (1 - vertical) ** 2.35
  const beta = 0.688 - 0.254 * elevation
  const tilt = 0.10 + 0.36 * elevation
  const focal = height * 11
  const co = Math.cos(tilt), si = Math.sin(tilt)
  const distance = (wx - cx) / (Math.tan(beta) - (wx - cx) * co / focal)
  function camera(x, y, z) {
    const perspective = focal / (focal + y * si - z * co)
    return [cx + x * perspective, cy + (y * co + z * si) * perspective]
  }
  const unit = height / size
  const wall = (u, y) => camera(distance * Math.tan(beta) + u * unit / Math.cos(beta), y * unit, -distance)
  const wy = wall(0, 0)[1]
  const baseY = cy + height * (0.725 + 0.095 * elevation)
  const horizon = Math.min(baseY - 0.025 * height, h * (0.735 - 0.050 * vertical))
  return {
    w, h, cx, cy, wx, wy, beta, tilt, focal, camera, wall, unit, height, baseY, horizon, vertical,
    scale: Math.min(pixelRatio, 2, 2450 / Math.max(w, h))
  }
}

const clamp = x => Math.max(0, Math.min(1, x))
function smooth(x) { x = clamp(x); return x * x * (3 - 2 * x) }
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

// 细腻的晨光矿物质灰泥噪声，仅在画幅改变或切换作品色调时生成。
function noiseTable(random) {
  const data = Float32Array.from({ length: 65536 }, () => random() - 0.5)
  return (x, y) => {
    const a = (x | 0) & 255, b = (a + 1) & 255, j = ((y | 0) & 255) << 8, k = (j + 256) & 65535
    const fx = x % 1, fy = y % 1
    return (data[j + a] * (1 - fx) + data[j + b] * fx) * (1 - fy) + (data[k + a] * (1 - fx) + data[k + b] * fx) * fy
  }
}

function daylightWall(ctx, s, tint = [0.95, 0.985, 0.975]) {
  const { width: w, height: h } = ctx.canvas
  const random = randomSequence(37852)
  const n = noiseTable(random)
  const px = ctx.createImageData(w, h)
  const scale = w / s.w
  const dx = s.wx * scale, dy = s.wy * scale, horizon = s.horizon * scale
  const radiusX = Math.max(s.height * 1.18, w / scale * 0.275) * scale
  const radiusY = Math.max(s.height * 1.06, s.h * 0.39) * scale
  const [tr, tg, tb] = tint
  const p = px.data

  for (let y = 0, k = 0; y < h; y++) {
    const v = (y - dy) / radiusY
    const above = y < horizon
    const floor = (y - horizon) / Math.max(1, h - horizon)
    const wallCrease = above ? 1 - 0.055 * Math.exp((y - horizon) / (h * 0.055)) : 1
    const floorFade = above ? 1 : Math.exp(-floor * 1.35)
    for (let x = 0; x < w; x++) {
      const u = (x - dx) / radiusX, along = x / w
      const r = Math.sqrt((u + 0.14 * v) * (u + 0.14 * v) + v * v)
      const paper = n(x * 0.025, y * 0.027) * 0.55 + n(x * 0.075, y * 0.085) * 0.35
      const grain = random() - 0.5
      const fine = n(x * 0.34, y * 0.38)
      const patches = n(x * 0.0045, y * 0.0055) * 0.028 + n(x * 0.011, y * 0.013) * 0.024
      const tex = paper * 2.4 + fine * 1.3 + grain * 1.6

      if (above) {
        const beam = smooth((1.06 - r) * 1.85)
        const diffuse = Math.exp(-1.25 * r * r)
        const scattered = Math.exp(-0.36 * (u * u + v * v))
        const windowSweep = 0.045 * Math.exp(-1.1 * (v - 0.26 * u + 0.18) ** 2) * (1 - along * 0.7)
        const vignette = 1 - 0.05 * Math.abs(along - 0.52) - 0.03 * (y / h)
        const light = clamp(0.845 * vignette + 0.085 * beam + 0.075 * diffuse + 0.045 * scattered + windowSweep)
        const lum = light * wallCrease * (1 + patches) * 255
        const sunWarm = (beam * 0.5 + diffuse * 0.5) * 5.2
        p[k++] = clamp((lum * tr + sunWarm + tex) / 255) * 255
        p[k++] = clamp((lum * tg + sunWarm * 0.75 + tex) / 255) * 255
        p[k++] = clamp((lum * tb + sunWarm * 0.25 + tex) / 255) * 255
        p[k++] = 255
      } else {
        const bounce = 0.48 * Math.exp(-3.4 * u * u) + 0.38 * Math.exp(-0.7 * u * u)
        const stone = n(x * 0.018, y * 0.22) * 0.035 + n(x * 0.035, y * 0.36) * 0.025
        const lum = (202 + 24 * floorFade + 15 * bounce * floorFade) * (1 + stone)
        p[k++] = clamp((lum * (tr * 0.985) + tex * 1.15) / 255) * 255
        p[k++] = clamp((lum * (tg * 0.992) + tex * 1.15) / 255) * 255
        p[k++] = clamp((lum * (tb * 0.995) + tex * 1.15) / 255) * 255
        p[k++] = 255
      }
    }
  }
  ctx.putImageData(px, 0, 0)
}

// 轻盈素白石质悬台：纤薄比例、柔和天青漫射底影与丝缎银青细边。
function podium(ctx, { cx, height, baseY, vertical }) {
  const radius = height * (0.62 - 0.098 * vertical)
  const tilt = 0.142 + 0.245 * vertical
  const depth = 0.142
  ctx.save()
  ctx.translate(cx, baseY)
  ctx.scale(radius, radius)

  // 轻盈浮空底影（偏天青灰，绝非沉重纯黑）
  pool(ctx, 0.06, depth + 0.02, 1.48, tilt * 1.42, ['rgba(30,58,54,0.22)', 'rgba(38,66,62,0.08)', 'rgba(38,66,62,0)'])
  pool(ctx, -0.44, depth + 0.04, 1.38, tilt * 1.18, ['rgba(34,62,58,0.12)', 'rgba(34,62,58,0)'])

  const rim = ['#c4ccc9', '#f4f7f6', '#d8dfdd', '#aeb8b5', '#ffffff', '#cfd7d5', '#eff3f2', '#bcc5c2']
  const stone = ['#cfd6d4', '#e5eae8', '#dae0de', '#cdd4d2', '#dfe5e3', '#f1f5f4', '#dce2e0', '#c7cfcd']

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

  cylinder(0.962, depth - 0.036, 0.032, ['#aebfba', '#cad8d4', '#b8c8c3', '#dce7e4', '#a7b9b4'])
  cylinder(0.985, depth - 0.048, 0.011, rim)
  cylinder(1, 0.010, depth - 0.056, stone)
  cylinder(0.996, 0.003, 0.010, rim)
  cylinder(1, 0, 0.006, ['#cedcd8', '#f6faf9', '#d7e3e0', '#ffffff', '#c8d7d3', '#eef5f3'])

  // 素白磨砂台面 + 雕塑投落于台面的浅淡漫射影
  ellipse(0.996, 0, stops(ctx.createLinearGradient(-1, -0.14, 0.85, 0.16),
    ['#e5efec', '#f2f7f5', '#ebf3f1', '#f9fcfb', '#ffffff']))
  pool(ctx, -0.04, 0.0, 0.72, tilt * 0.78, ['rgba(32,62,58,0.14)', 'rgba(38,68,64,0.06)', 'rgba(38,68,64,0)'])

  ctx.lineWidth = 0.0032
  ctx.strokeStyle = 'rgba(255,255,255,0.78)'
  ctx.beginPath(); ctx.ellipse(0, 0, 0.885, tilt * 0.885, 0, 0, Math.PI * 2); ctx.stroke()
  ctx.strokeStyle = 'rgba(42,74,68,0.14)'
  ctx.beginPath(); ctx.ellipse(0, 0, 0.878, tilt * 0.878, 0, 0, Math.PI * 2); ctx.stroke()

  // 前缘柔亮日光反光
  pool(ctx, 0.62, tilt * 0.72, 0.34, 0.022, ['rgba(255,255,255,0.68)', 'rgba(255,255,255,0)'], -tilt * 0.85)
  ctx.restore()
}

export function drawRoom(container, s, work) {
  const { w, h, wx, cx, cy, horizon, scale, height } = s
  const ctx = surface(container.querySelector('#room'), w, h, scale)
  daylightWall(ctx, s, work?.theme?.wallTint)

  // 墙面与地面之间的细腻建筑交线
  ctx.fillStyle = 'rgba(36, 62, 58, 0.13)'
  ctx.fillRect(0, horizon, w, 0.85)
  const base = ctx.createLinearGradient(0, horizon, 0, horizon + 10)
  ctx.fillStyle = stops(base, ['rgba(36, 62, 58, 0.075)', 'rgba(36, 62, 58, 0)'])
  ctx.fillRect(0, horizon, w, 10)

  podium(ctx, s)

  // 轻盈晨光微尘与柔和空气光晕（以柔边椭圆叠加，避免硬边光束折痕）
  const air = surface(container.querySelector('#air'), w, h, scale)
  pool(air, w * 0.24, h * 0.22, w * 0.42, h * 0.44, ['rgba(255,255,255,0.16)', 'rgba(255,255,255,0.06)', 'rgba(255,255,255,0)'], 0.34)
  pool(air, cx * 1.05, cy * 0.88, height * 1.25, height * 1.05, ['rgba(255,255,255,0.14)', 'rgba(255,255,255,0)'], 0.24)

  const random = randomSequence(7812)
  for (let i = 0; i < Math.min(w * h * 0.00024, 240); i++) {
    const x = random() * w, y = random() * h
    const distance = Math.abs(y - cy - 0.16 * (x - cx)) / height
    const a = clamp(0.95 - distance) * random() * 0.42 * clamp((wx - x) / height + 0.15)
    if (a < 0.04 || y > horizon) continue
    const r = 0.4 + random() ** 3.5 * 1.1
    air.fillStyle = 'rgba(255,255,255,' + a + ')'
    air.beginPath(); air.arc(x, y, r, 0, Math.PI * 2); air.fill()
    if (r > 1.05) pool(air, x, y, 4.2 * r, 4.2 * r, ['rgba(255,255,255,' + (a * 0.35) + ')', 'rgba(255,255,255,0)'])
  }
}
