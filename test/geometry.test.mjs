import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blocks, silhouettes, size, projectShadow } from '../dist/sculpture.mjs'

test('the volume uses separate solid pieces at a fixed scale', () => {
  assert.ok(blocks.length > 1)
  const occupied = new Set()
  for (const { x, y, z, w, h, d } of blocks) {
    assert.ok(w > 0 && h > 0 && d > 0)
    for (let i = x; i < x+w; ++i) for (let j = y; j < y+h; ++j) for (let k = z; k < z+d; ++k) {
      const cell = (i * size + j) * size + k
      assert.ok(!occupied.has(cell))
      occupied.add(cell)
    }
  }
})

for (const [i, name] of ['山','水'].entries()) {
  test('parallel rays at ' + i*90 + '° produce exactly ' + name, () => {
    const actual = Array.from({length: size}, () => new Uint8Array(size))
    for (const block of blocks) {
      const {left, right} = projectShadow(block, i * Math.PI / 2)
      for (let y = block.y; y < block.y + block.h; y++) actual[y].fill(1, Math.round(left+size/2), Math.round(right+size/2))
    }
    assert.ok(actual.some(row => row.includes(1) && row.includes(0)))
    assert.deepEqual(actual,silhouettes[i])
  })
}

test('mid-turn shadow bounds agree with the eight rotated corners', () => {
  for (const angle of [0.061,0.45,Math.PI/4,1.31]) for (const b of blocks){
    const xValues = [b.x,b.x+b.w].flatMap(x => [b.z,b.z+b.d].map(z =>
      (x-size/2)*Math.cos(angle) + (z-size/2)*Math.sin(angle)))
    const bound = projectShadow(b, angle)
    assert.ok(Math.abs(bound.left - Math.min(...xValues)) < 1e-8)
    assert.ok(Math.abs(bound.right - Math.max(...xValues)) < 1e-8)
  }
})
