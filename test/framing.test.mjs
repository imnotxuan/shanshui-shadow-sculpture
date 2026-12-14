import { test } from 'node:test'
import assert from 'node:assert/strict'
import { works, tourQuat, quatToMat3, worldMatrixFromLight, projectBoxZonogon, size } from '../dist/sculpture.mjs'
import { stageLayout } from '../dist/studio.mjs'

for (const [w, h] of [[320,568],[390,844],[430,932],[540,850],[620,670],[720,900],[800,800],[1024,768],[1280,720],[1600,900],[844,390]]) {
  test('all rigid sculptures and projected characters stay inside ' + w + '×' + h, () => {
    const s = stageLayout(w, h)
    let minimum = w
    const poly = new Float64Array(12)
    for (const work of works) {
      const step = work.mode === 'tri' ? 6 : 5
      for (let deg = 0; deg <= work.maxDegrees; deg += step) {
        const M = quatToMat3(tourQuat(work, deg))
        const W = worldMatrixFromLight(M, s.beta)
        for (const b of work.blocks) {
          projectBoxZonogon(b, M, poly)
          for (let i = 0; i < 12; i += 2) {
            const [wu] = s.wall(poly[i], poly[i + 1])
            minimum = Math.min(minimum, wu, w - wu)
          }
          for (const x of [b.x - size / 2, b.x + b.w - size / 2])
            for (const y of [b.y - size / 2, b.y + b.h - size / 2])
              for (const z of [b.z - size / 2, b.z + b.d - size / 2]) {
                const wx = W[0] * x + W[1] * y + W[2] * z
                const wy = W[3] * x + W[4] * y + W[5] * z
                const wz = W[6] * x + W[7] * y + W[8] * z
                const [u, v] = s.camera(wx * s.unit, wy * s.unit, wz * s.unit)
                minimum = Math.min(minimum, u, v, w - u, h - v)
              }
        }
      }
    }
    assert.ok(minimum >= w * 0.025, 'minimum margin ' + minimum.toFixed(1) + 'px')
  })
}

test('angled matte paper screen keeps near 1:1 shadow aspect ratio across desktop viewports', () => {
  for (const [w, h] of [[1024, 768], [1280, 800], [1440, 900], [1600, 900]]) {
    const s = stageLayout(w, h, 2)
    const [lx, ly] = s.wall(-50, 0)
    const [rx, ry] = s.wall(50, 0)
    const [tx, ty] = s.wall(0, -50)
    const [bx, by] = s.wall(0, 50)
    const spanX = Math.hypot(rx - lx, ry - ly)
    const spanY = Math.hypot(bx - tx, by - ty)
    const aspect = spanX / spanY
    assert.ok(aspect >= 0.96 && aspect <= 1.07, `expected ~1:1 perspective aspect on ${w}×${h}, got ${aspect.toFixed(3)}`)
    for (const [px, py] of s.screenQuad) {
      assert.ok(px >= 0 && px <= w && py >= 0 && py <= h, `screenQuad out of bounds on ${w}×${h}`)
    }
  }
})
