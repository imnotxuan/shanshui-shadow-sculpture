// 没有 WebGL 2 的浏览器仍能用同一批纯刚体几何与透视相机进行 360° 球心旋转观察。
import { size, worldMatrixFromLight } from './sculpture.mjs'
import { surface } from './studio.mjs'

const FACES = [
  { n: [1, 0, 0], pts: [[1,-1,-1],[1,-1,1],[1,1,1],[1,1,-1]] },
  { n: [-1, 0, 0], pts: [[-1,-1,1],[-1,-1,-1],[-1,1,-1],[-1,1,1]] },
  { n: [0, -1, 0], pts: [[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]] },
  { n: [0, 1, 0], pts: [[-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]] },
  { n: [0, 0, 1], pts: [[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]] },
  { n: [0, 0, -1], pts: [[1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]] }
]

export function softwareMetal(canvas, initialWork) {
  let ctx
  let work = initialWork
  return {
    setWork(next) { work = next },
    resize(s) { ctx = surface(canvas, s.w, s.h, s.scale) },
    draw(s, lightMat) {
      ctx.clearRect(0, 0, s.w, s.h)
      const W = worldMatrixFromLight(lightMat, s.beta)
      const [hue, sat] = work.theme.hsl
      const xform = (x, y, z) => [
        W[0] * x + W[1] * y + W[2] * z,
        W[3] * x + W[4] * y + W[5] * z,
        W[6] * x + W[7] * y + W[8] * z
      ]
      const sorted = work.blocks.map(b => {
        const x = b.x + (b.w - size) * 0.5
        const y = b.y + (b.h - size) * 0.5
        const z = b.z + (b.d - size) * 0.5
        const [wx, wy, wz] = xform(x, y, z)
        return { b, x, y, z, depth: wz - wy * Math.tan(s.tilt) }
      }).sort((a, b) => a.depth - b.depth)

      const viewY = -Math.sin(s.tilt), viewZ = Math.cos(s.tilt)
      for (const { b, x, y, z } of sorted) {
        const hw = b.w * 0.5, hh = b.h * 0.5, hd = b.d * 0.5
        for (const f of FACES) {
          const [nx, ny, nz] = xform(f.n[0], f.n[1], f.n[2])
          if (ny * viewY + nz * viewZ <= 0) continue
          const poly = f.pts.map(([sx, sy, sz]) => {
            const [wx, wy, wz] = xform(x + sx * hw, y + sy * hh, z + sz * hd)
            return s.camera(wx * s.unit, wy * s.unit, wz * s.unit)
          })
          const light = 32 + 22 * Math.max(0, -ny) + 18 * Math.max(0, -nx * 0.6 + nz * 0.8) + 6 * b.tone
          const l = Math.min(72, Math.max(24, light))
          ctx.beginPath()
          poly.forEach(([px, py], i) => i ? ctx.lineTo(px, py) : ctx.moveTo(px, py))
          ctx.closePath()
          ctx.fillStyle = `hsl(${hue}, ${sat}%, ${l}%)`
          ctx.fill()
          ctx.strokeStyle = 'rgba(232, 228, 220, 0.14)'
          ctx.lineWidth = 0.55
          ctx.stroke()
        }
      }
    }
  }
}
