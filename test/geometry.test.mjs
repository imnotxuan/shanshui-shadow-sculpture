import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  works, blocks, silhouettes, size,
  buildDual, buildDualConnected, analyzeConnectivity,
  createCustomWork, buildRigidSO3, buildTriOptimized, imageRgbaToGrid, isPictographic,
  mat3ToQuat, quatToMat3, mul3, rotX, rotY, rotZ,
  lightMatrix, projectShadow, projectShadowRect, projectBoxZonogon
} from '../dist/sculpture.mjs'

for (const work of works) {
  test(`${work.title} (${work.mode}): pure rigid, separate non-overlapping solid pieces`, () => {
    assert.equal(work.rigid, true)
    assert.ok(work.blocks.length > 1)
    const occupied = new Set()
    for (const { x, y, z, w, h, d } of work.blocks) {
      assert.ok(w > 0 && h > 0 && d > 0)
      assert.ok(x >= 0 && y >= 0 && z >= 0 && x + w <= size && y + h <= size && z + d <= size)
      for (let i = x; i < x + w; ++i)
        for (let j = y; j < y + h; ++j)
          for (let k = z; k < z + d; ++k) {
            const cell = (i * size + j) * size + k
            assert.ok(!occupied.has(cell), `overlap in ${work.id} at (${i},${j},${k})`)
            occupied.add(cell)
          }
    }
  })

  for (const [idx, stop] of work.stops.entries()) {
    test(`${work.title}: parallel rays at ${stop.degrees}° produce exactly ${stop.label}`, () => {
      const actual = Array.from({ length: size }, () => new Uint8Array(size))
      const M = quatToMat3(stop.q)
      const poly = new Float64Array(12)
      for (const block of work.blocks) {
        projectBoxZonogon(block, M, poly)
        let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
        for (let i = 0; i < 12; i += 2) {
          if (poly[i] < minU) minU = poly[i]
          if (poly[i] > maxU) maxU = poly[i]
          if (poly[i + 1] < minV) minV = poly[i + 1]
          if (poly[i + 1] > maxV) maxV = poly[i + 1]
        }
        const x0 = Math.round(minU + size / 2), x1 = Math.round(maxU + size / 2)
        const y0 = Math.round(minV + size / 2), y1 = Math.round(maxV + size / 2)
        for (let y = y0; y < y1; y++) actual[y].fill(1, x0, x1)
      }
      assert.ok(actual.some(row => row.includes(1) && row.includes(0)))
      assert.deepEqual(actual, work.silhouettes[idx])
    })
  }
}

test('default exports stay compatible with 山水', () => {
  assert.deepEqual(blocks, works[0].blocks)
  assert.deepEqual(silhouettes, works[0].silhouettes)
  for (const angle of [0.061, 0.45, Math.PI / 4, 1.31]) for (const b of blocks) {
    const xValues = [b.x, b.x + b.w].flatMap(x => [b.z, b.z + b.d].map(z =>
      (x - size / 2) * Math.cos(angle) + (z - size / 2) * Math.sin(angle)))
    const bound = projectShadow(b, angle)
    assert.ok(Math.abs(bound.left - Math.min(...xValues)) < 1e-8)
    assert.ok(Math.abs(bound.right - Math.max(...xValues)) < 1e-8)
  }
})

test('mat3ToQuat and quatToMat3 round-trip accurately across arbitrary 360° SO(3) rotations', () => {
  const sampleMats = [
    rotY(0), rotY(90), rotY(180), rotY(270),
    rotX(90), rotX(180), rotZ(90),
    mul3(rotX(90), rotY(90)),
    mul3(rotZ(42), mul3(rotX(-35.264), rotY(45))),
    mul3(rotZ(-137), mul3(rotX(118), rotY(-215)))
  ]
  for (const M of sampleMats) {
    const R = quatToMat3(mat3ToQuat(M))
    for (let i = 0; i < 9; i++) {
      assert.ok(Math.abs(R[i] - M[i]) < 1e-10, `mat mismatch at ${i}: ${R[i]} vs ${M[i]}`)
    }
  }
})

test('projectBoxZonogon matches exact 2D convex bounds of all 8 rotated 3D box corners across SO(3)', () => {
  const sampleMats = [
    rotY(0), rotY(90), rotY(180),
    mul3(rotX(90), rotY(90)),
    mul3(rotZ(33), mul3(rotX(57), rotY(128))),
    mul3(rotZ(-71), mul3(rotX(-144), rotY(251)))
  ]
  const box = { x: 18, y: 24, z: 31, w: 17, h: 23, d: 13 }
  const poly = new Float64Array(12)
  for (const M of sampleMats) {
    projectBoxZonogon(box, M, poly)
    // Check bounding box & convexity (every cross product along the 6-gon has consistent >= 0 sign)
    const us = [], vs = []
    for (const x of [box.x - size / 2, box.x + box.w - size / 2])
      for (const y of [box.y - size / 2, box.y + box.h - size / 2])
        for (const z of [box.z - size / 2, box.z + box.d - size / 2]) {
          us.push(M[0] * x + M[1] * y + M[2] * z)
          vs.push(M[3] * x + M[4] * y + M[5] * z)
        }
    let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
    for (let i = 0; i < 12; i += 2) {
      minU = Math.min(minU, poly[i]); maxU = Math.max(maxU, poly[i])
      minV = Math.min(minV, poly[i + 1]); maxV = Math.max(maxV, poly[i + 1])
    }
    assert.ok(Math.abs(minU - Math.min(...us)) < 1e-8)
    assert.ok(Math.abs(maxU - Math.max(...us)) < 1e-8)
    assert.ok(Math.abs(minV - Math.min(...vs)) < 1e-8)
    assert.ok(Math.abs(maxV - Math.max(...vs)) < 1e-8)
    // Verify non-self-intersecting CCW convex winding (all edge cross products >= -1e-7)
    for (let i = 0; i < 6; i++) {
      const i0 = i * 2, i1 = ((i + 1) % 6) * 2, i2 = ((i + 2) % 6) * 2
      const ax = poly[i1] - poly[i0], ay = poly[i1 + 1] - poly[i0 + 1]
      const bx = poly[i2] - poly[i1], by = poly[i2 + 1] - poly[i1 + 1]
      assert.ok(ax * by - ay * bx >= -1e-7, 'zonogon edge order not convex')
    }
  }
})

function makeBarGrid(rects) {
  const grid = Array.from({ length: size }, () => new Uint8Array(size))
  for (const [x0, y0, x1, y1] of rects) {
    for (let y = y0; y < y1; y++) grid[y].fill(1, x0, x1)
  }
  return grid
}

test('createCustomWork solves 一 ↔ 丨 as 100% exact pure rigid pitch sculpture (zero moving parts)', () => {
  const yi = makeBarGrid([[12, 52, 108, 68]])
  const shu = makeBarGrid([[52, 12, 68, 108]])
  const work = createCustomWork(['一', '丨'], [yi, shu], { glazeId: 'bamboo' })
  assert.equal(work.rigid, true)
  assert.equal(work.segments, undefined)
  const poly = new Float64Array(12)
  for (const [idx, stop] of work.stops.entries()) {
    const M = quatToMat3(stop.q)
    const actual = Array.from({ length: size }, () => new Uint8Array(size))
    for (const block of work.blocks) {
      projectBoxZonogon(block, M, poly)
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
      for (let i = 0; i < 12; i += 2) {
        minU = Math.min(minU, poly[i]); maxU = Math.max(maxU, poly[i])
        minV = Math.min(minV, poly[i + 1]); maxV = Math.max(maxV, poly[i + 1])
      }
      const x0 = Math.round(minU + size / 2), x1 = Math.round(maxU + size / 2)
      const y0 = Math.round(minV + size / 2), y1 = Math.round(maxV + size / 2)
      for (let y = y0; y < y1; y++) actual[y].fill(1, x0, x1)
    }
    assert.deepEqual(actual, work.silhouettes[idx])
  }
})

test('createCustomWork solves 4-char sequences as 100% pure rigid SO(3) sculpture with high recall', () => {
  const seq = [works[0].silhouettes[0], works[1].silhouettes[0], works[2].silhouettes[1], works[3].silhouettes[0]]
  const work = createCustomWork(['山', '风', '雨', '春'], seq, { glazeId: 'sky' })
  assert.equal(work.rigid, true)
  assert.equal(work.segments, undefined)
  assert.equal(work.stops.length, 4)
  assert.ok(work.blocks.length > 50)
  const { recalls } = buildRigidSO3(seq, work.stops.map(st => st.mat), { seed: 99, maxHalo: 1.45 })
  const mean = recalls.reduce((a, b) => a + b, 0) / recalls.length
  for (const r of recalls) assert.ok(r > 0.75, 'expected per-view recall > 0.75, got ' + r)
  assert.ok(mean > 0.85, 'expected mean recall > 0.85, got ' + mean)
})

test('createCustomWork solves 丨 ↔ 一 via pure rigid roll (rowColCompat) with 100% exact shadows', () => {
  const shu = makeBarGrid([[52, 12, 68, 108]])
  const yi = makeBarGrid([[12, 52, 108, 68]])
  const work = createCustomWork(['丨', '一'], [shu, yi], { glazeId: 'celadon' })
  assert.equal(work.rigid, true)
  const poly = new Float64Array(12)
  for (const [idx, stop] of work.stops.entries()) {
    const M = quatToMat3(stop.q)
    const actual = Array.from({ length: size }, () => new Uint8Array(size))
    for (const block of work.blocks) {
      projectBoxZonogon(block, M, poly)
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity
      for (let i = 0; i < 12; i += 2) {
        minU = Math.min(minU, poly[i]); maxU = Math.max(maxU, poly[i])
        minV = Math.min(minV, poly[i + 1]); maxV = Math.max(maxV, poly[i + 1])
      }
      const x0 = Math.round(minU + size / 2), x1 = Math.round(maxU + size / 2)
      const y0 = Math.round(minV + size / 2), y1 = Math.round(maxV + size / 2)
      for (let y = y0; y < y1; y++) actual[y].fill(1, x0, x1)
    }
    assert.deepEqual(actual, work.silhouettes[idx])
  }
})

test('imageRgbaToGrid auto-detects round face emoji as woodcut stencil while preserving silhouette option', () => {
  assert.equal(isPictographic('🦋'), true)
  assert.equal(isPictographic('🐼'), true)
  assert.equal(isPictographic('☀️'), true)
  assert.equal(isPictographic('山'), false)
  assert.equal(isPictographic('A'), false)

  // Synthesize a bright round smiley face (radius 46) with two dark eyes & a dark mouth
  const rgba = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = x - 60, dy = y - 60
    if (dx * dx + dy * dy > 46 * 46) continue
    const o = (y * size + x) * 4
    const leftEye = (x - 44) ** 2 + (y - 48) ** 2 <= 6 * 6
    const rightEye = (x - 76) ** 2 + (y - 48) ** 2 <= 6 * 6
    const mouth = y >= 72 && y <= 80 && x >= 42 && x <= 78
    if (leftEye || rightEye || mouth) {
      rgba[o] = 28; rgba[o + 1] = 24; rgba[o + 2] = 20; rgba[o + 3] = 255
    } else {
      rgba[o] = 252; rgba[o + 1] = 214; rgba[o + 2] = 74; rgba[o + 3] = 255
    }
  }
  const autoGrid = imageRgbaToGrid(rgba, 92, 92, 'auto')
  const silGrid = imageRgbaToGrid(rgba, 92, 92, 'silhouette')
  // Silhouette fills the cheek (x=60, y=58), whereas auto woodcut carves out the bright cheek while keeping eyes + rim!
  assert.equal(silGrid[58][60], 1)
  assert.equal(autoGrid[58][60], 0)
  assert.equal(autoGrid[48][44], 1) // left eye
  assert.equal(autoGrid[48][76], 1) // right eye
  assert.equal(autoGrid[76][60], 1) // mouth
  assert.equal(autoGrid[15][60], 1) // top rim border
})

test('buildTriOptimized preserves Sun, Crescent Moon, and Star with >= 90% recall, >= 96% precision, and upright wall shadows', () => {
  const half = (size - 1) / 2
  const mk = fn => Array.from({ length: size }, (_, y) => {
    const row = new Uint8Array(size)
    const ny = (y - half) / half
    for (let x = 0; x < size; x++) {
      const nx = (x - half) / half
      if (fn(nx, ny)) row[x] = 1
    }
    return row
  })
  const sun = mk((nx, ny) => {
    const r = Math.hypot(nx, ny), a = Math.atan2(ny, nx)
    return r <= 0.45 || (r >= 0.56 && r <= 0.88 && Math.cos(8 * a) > 0.72 + (r - 0.56) * 0.7)
  })
  const moon = mk((nx, ny) => Math.hypot(nx, ny) <= 0.86 && Math.hypot(nx + 0.26, ny + 0.24) >= 0.72)
  const star = mk((nx, ny) => {
    const r = Math.hypot(nx, ny), a = Math.atan2(ny, nx)
    return r <= 0.42 + 0.46 * (0.5 + 0.5 * Math.cos(5 * (a + Math.PI / 2))) ** 1.6
  })
  const tri = buildTriOptimized([sun, moon, star], { seed: 2026 })
  assert.ok(tri.blocks.length > 50)
  for (const r of tri.recalls) assert.ok(r >= 0.90, 'expected >= 90% recall, got ' + (r * 100).toFixed(1) + '%')
  for (const p of tri.precisions) assert.ok(p >= 0.96, 'expected >= 96% precision, got ' + (p * 100).toFixed(1) + '%')

  const projectWall = mat => {
    const M = quatToMat3(mat3ToQuat(mat))
    const poly = new Float64Array(12)
    const out = Array.from({ length: size }, () => new Uint8Array(size))
    for (const b of tri.blocks) {
      projectBoxZonogon(b, M, poly)
      let minY = Infinity, maxY = -Infinity
      for (let i = 1; i < 12; i += 2) { minY = Math.min(minY, poly[i]); maxY = Math.max(maxY, poly[i]) }
      const y0 = Math.max(0, Math.floor(minY + size / 2))
      const y1 = Math.min(size - 1, Math.ceil(maxY + size / 2))
      for (let y = y0; y <= y1; y++) {
        const py = y + 0.5 - size / 2
        let lx = Infinity, rx = -Infinity
        for (let i = 0; i < 6; i++) {
          const j = (i + 1) % 6
          const x1 = poly[i * 2], y1p = poly[i * 2 + 1], x2 = poly[j * 2], y2p = poly[j * 2 + 1]
          if ((y1p <= py && y2p > py) || (y2p <= py && y1p > py)) {
            const ix = x1 + (py - y1p) * (x2 - x1) / (y2p - y1p)
            if (ix < lx) lx = ix
            if (ix > rx) rx = ix
          }
        }
        if (lx <= rx) out[y].fill(1, Math.max(0, Math.floor(lx + size / 2)), Math.min(size, Math.ceil(rx + size / 2)))
      }
    }
    return out
  }

  // Verify Sun center disk is solid and at least 7 of 8 radial ray sectors survive intact
  const projSun = projectWall(tri.mats[0])
  let cxSum = 0, cySum = 0, cnt = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (projSun[y][x]) { cxSum += x; cySum += y; cnt++ }
  const scx = cxSum / cnt, scy = cySum / cnt
  let coreHit = 0, coreTot = 0
  const rayHits = new Int32Array(8)
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (x - scx) / half, dy = (y - scy) / half
    const r = Math.hypot(dx, dy)
    if (r <= 0.30) { coreTot++; if (projSun[y][x]) coreHit++ }
    if (r >= 0.48 && r <= 0.90 && projSun[y][x]) {
      const ang = ((Math.atan2(dy, dx) * 180 / Math.PI) + 360 + 22.5) % 360
      rayHits[Math.floor(ang / 45) % 8]++
    }
  }
  assert.ok(coreHit / coreTot >= 0.95, `sun core disk damaged: ${(100 * coreHit / coreTot).toFixed(1)}%`)
  const activeRays = rayHits.filter(h => h >= 4).length
  assert.ok(activeRays >= 7, `expected >= 7 of 8 sun rays, got ${activeRays} (${Array.from(rayHits)})`)

  // Verify the projected Moon at stop 1 is actually upright (heavier on bottom-right than upper-left)
  const projMoon = projectWall(tri.mats[1])
  let topLeft = 0, bottomRight = 0
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (!projMoon[y][x]) continue
    if (x < size / 2 && y < size / 2) topLeft++
    if (x >= size / 2 && y >= size / 2) bottomRight++
  }
  assert.ok(bottomRight > topLeft * 3, `crescent orientation wrong: bottomRight=${bottomRight}, topLeft=${topLeft}`)
})

test('buildDualConnected reduces 山水 6-connected components to 1 with zero pixel diff on both shadows and no volume bloat', () => {
  const shanshui = works[0]
  const [A, B] = shanshui.silhouettes
  const opts = { seed: 852, minW: 5, spanW: 14, minH: 4, spanH: 18 }
  const orig = buildDual([A, B], opts)
  const conn = buildDualConnected([A, B], opts)
  const oStat = analyzeConnectivity(orig)
  const cStat = analyzeConnectivity(conn)

  const diffPair = list => {
    const pA = Array.from({ length: size }, () => new Uint8Array(size))
    const pB = Array.from({ length: size }, () => new Uint8Array(size))
    for (const b of list) for (let y = b.y; y < b.y + b.h; y++) {
      pA[y].fill(1, b.x, b.x + b.w)
      pB[y].fill(1, b.z, b.z + b.d)
    }
    let diffA = 0, diffB = 0
    for (let y = 0; y < size; y++) for (let i = 0; i < size; i++) {
      if (pA[y][i] !== A[y][i]) diffA++
      if (pB[y][i] !== B[y][i]) diffB++
    }
    return { diffA, diffB }
  }

  assert.equal(cStat.overlap, 0)
  assert.deepEqual(diffPair(orig), { diffA: 0, diffB: 0 })
  assert.deepEqual(diffPair(conn), { diffA: 0, diffB: 0 })
  assert.equal(cStat.components, 1)
  assert.ok(cStat.components < oStat.components, `expected fewer components: ${cStat.components} vs ${oStat.components}`)
  assert.ok(cStat.voxels <= oStat.voxels * 1.15, `expected no volume bloat: ${cStat.voxels} vs ${oStat.voxels}`)
})

test('createCustomWork rejects invalid character counts and empty glyphs', () => {
  const blank = makeBarGrid([])
  const bar = makeBarGrid([[20, 20, 100, 40]])
  assert.throws(() => createCustomWork(['山'], [bar]))
  assert.throws(() => createCustomWork(['1', '2', '3', '4', '5'], Array(5).fill(bar)))
  assert.throws(() => createCustomWork(['空', '山'], [blank, bar]))
})
