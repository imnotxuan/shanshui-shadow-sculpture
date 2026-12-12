// 没有 WebGL 2 的浏览器仍能用同一批几何体和透视相机观察两个投影。
import {blocks,size} from './sculpture.mjs'
import {surface} from './studio.mjs'

export function softwareMetal(canvas) {
  let ctx
  return {
    resize(s) { ctx=surface(canvas,s.w,s.h,s.scale) },
    draw(s,angle) {
      ctx.clearRect(0,0,s.w,s.h)
      const c=Math.cos(angle-s.beta),sn=Math.sin(angle-s.beta)
      const vertices=(x,y,z)=>s.camera((c*x+sn*z)*s.unit,y*s.unit,(c*z-sn*x)*s.unit)
      const sorted=blocks.map(b=>{
        const x=b.x+(b.w-size)/2, y=b.y+(b.h-size)/2, z=b.z+(b.d-size)/2
        return {b,x,y,z,depth:c*z-sn*x-y*Math.tan(s.tilt)}
      }).sort((a,b)=>a.depth-b.depth)
      for (const {b,x,y,z} of sorted) {
        const a=b.w/2*(sn>0?-1:1), d=b.d/2,t=b.h/2
        const p=[[a,-t,d],[-a,-t,d],[-a,-t,-d],[a,-t,-d],[a,t,d],[-a,t,d],[a,t,-d]]
          .map(([dx,dy,dz])=>vertices(x+dx,y+dy,z+dz))
        function face(indices,brightness) {
          const l=brightness*(.59+.61*b.tone)
          const g=ctx.createLinearGradient(...p[indices[1]],...p[indices[3]])
          g.addColorStop(0,'hsl(36,52%,'+l+'%)')
          g.addColorStop(1,'hsl(31,68%,'+l*.55+'%)')
          ctx.beginPath()
          for(const i of indices) ctx.lineTo(...p[i])
          ctx.closePath()
          ctx.fillStyle=g;ctx.fill()
          ctx.strokeStyle='#ecc48885';ctx.lineWidth=.65;ctx.stroke()
        }
        face([0,1,5,4],32+28*Math.cos(angle))
        face([0,3,6,4],24+31*Math.sin(angle))
        face([0,1,2,3],75)
      }
    }
  }
}
