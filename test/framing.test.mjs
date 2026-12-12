import {test} from 'node:test'
import assert from 'node:assert/strict'
import {blocks,projectShadow,size} from '../dist/sculpture.mjs'
import {stageLayout} from '../dist/studio.mjs'

for (const [w,h] of [[320,568],[390,844],[430,932],[540,850],[620,670],[720,900],[800,800],[1024,768],[1280,720],[1600,900],[844,390]]) {
  test('the sculpture and projected character stay inside '+w+'×'+h, () => {
    const s = stageLayout(w,h)
    let minimum = w
    for(let i=0;i<=90;i+=2) {
      const a = i*Math.PI/180, co=Math.cos(a-s.beta), si=Math.sin(a-s.beta)
      for(const b of blocks) {
        const {left,right}=projectShadow(b,a)
        for(const y of [b.y-size/2,b.y+b.h-size/2]) {
          minimum=Math.min(minimum,s.wall(left,y)[0],w-s.wall(right,y)[0])
          for(const x of [b.x-size/2,b.x+b.w-size/2]) for(const z of [b.z-size/2,b.z+b.d-size/2]) {
            const [u,v]=s.camera((co*x+si*z)*s.unit,y*s.unit,(-si*x+co*z)*s.unit)
            minimum=Math.min(minimum,u,v,w-u,h-v)
          }
        }
      }
    }
    assert.ok(minimum>=w*.025, 'minimum margin '+minimum.toFixed(1)+'px')
  })
}
