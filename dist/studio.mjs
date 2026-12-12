import {randomSequence,size} from './sculpture.mjs'

export function surface(canvas,width,height,scale,x=0,y=0) {
  canvas.width = Math.round(width*scale)
  canvas.height = Math.round(height*scale)
  Object.assign(canvas.style, {width:width+'px', height:height+'px', left:x+'px', top:y+'px'})
  const ctx = canvas.getContext('2d')
  ctx.scale(canvas.width/width,canvas.height/height)
  return ctx
}

// 以实物高度为单位。墙面在世界坐标 z = -distance，正 z 朝向观众。
export function stageLayout(w,h,pixelRatio=1) {
  const ratio = w/h
  const vertical = Math.max(0,Math.min(1,(1.14-ratio)/.65))
  const compact = w<=620 && w<h
  const height = Math.min(h*.392, w*(.267+.123*vertical))
  const cx = w*(.315-.009*vertical)
  const cy = h*(.466+.092*vertical) - (compact ? Math.max(30, 98-.08*h) : 0)
  const wx = w*(.692+.006*vertical)
  const elevation = 1-(1-vertical)**2.35
  const beta = .688-.254*elevation
  const tilt = .10+.36*elevation
  const focal = height*11
  const co = Math.cos(tilt), si = Math.sin(tilt)
  const distance = (wx-cx)/(Math.tan(beta)-(wx-cx)*co/focal)
  function camera(x,y,z) {
    const perspective = focal/(focal + y*si-z*co)
    return [cx+x*perspective, cy+(y*co+z*si)*perspective]
  }
  const unit=height/size
  const wall = (u,y) => camera(distance*Math.tan(beta)+u*unit/Math.cos(beta),y*unit,-distance)
  const wy = wall(0,0)[1]
  const baseY = cy + height*(.69+.11*elevation)
  const horizon = Math.min(baseY-.025*height, h*(.711-.053*vertical))
  return {w,h,cx,cy,wx,wy,beta,tilt,focal,camera,wall,unit,height,baseY,horizon,vertical,
    scale:Math.min(pixelRatio,2,2450/Math.max(w,h))}
}

const clamp = x => Math.max(0, Math.min(1, x))
function smooth(x) { x=clamp(x); return x*x*(3-2*x) }
function stops(g,colors) {
  for (let i=0;i<colors.length;i++) g.addColorStop(i/(colors.length-1),colors[i])
  return g
}

function pool(ctx,x,y,rx,ry,colors,tilt=0) {
  ctx.save()
  ctx.translate(x,y)
  ctx.rotate(tilt)
  ctx.scale(rx,ry)
  ctx.fillStyle = stops(ctx.createRadialGradient(0,0,0,0,0,1),colors)
  ctx.fillRect(-1,-1,2,2)
  ctx.restore()
}

// 分层噪声只在画幅改变时生成，转动作品时复用静态布景。
function noiseTable(random) {
  const data = Float32Array.from({length:65536},()=>random()-.5)
  return (x,y) => {
    const a = (x|0)&255, b = (a+1)&255, j = ((y|0)&255)<<8, k = (j+256)&65535
    const fx=x%1, fy=y%1
    return (data[j+a]*(1-fx)+data[j+b]*fx)*(1-fy)+(data[k+a]*(1-fx)+data[k+b]*fx)*fy
  }
}

function plaster(ctx,s) {
  const {width:w,height:h}=ctx.canvas
  const random=randomSequence(37852)
  const n=noiseTable(random)
  const px = ctx.createImageData(w,h)
  const scale=w/s.w
  const dx = s.wx*scale, dy = s.wy*scale, horizon=s.horizon*scale
  const radiusX = Math.max(s.height*1.1,w/scale*.246)*scale
  const radiusY = Math.max(s.height*.99,s.h*.36)*scale
  const p=px.data
  for(let y=0,k=0;y<h;y++) {
    const v=(y-dy)/radiusY
    const above=y<horizon
    const floor=(y-horizon)/(h-horizon)
    const falloff=above ? 1-.33*Math.exp((y-horizon)/(h*.065)) : Math.exp(-floor*4)
    for(let x=0;x<w;x++) {
      const u=(x-dx)/radiusX, along=x/w
      const r=Math.sqrt((u+.17*v)*(u+.17*v)+v*v)
      const gravel = n(x*.029,y*.031)*.56+n(x*.085,y*.095)*.37+n(x*.183,y*.21)*.31
      const grain = random()-.5
      const grit = n(x*.39,y*.45)
      const rough = 1+gravel*.106+grit*.093+grain*.116
      const patches = n(x*.005,y*.006)*.066+n(x*.011,y*.014)*.068
      const ambient = 8 + 14*(1-Math.abs(x/w-.5))*(1-y/h)
      let light
      if(above) {
        const beam = smooth((1.04-r)*2.02)
        const diffuse = Math.exp(-1.54*r*r)
        const scattered = Math.exp(-.46*(u*u+v*v))
        const streaks = n(x*.034,y*.0018)*.03
        const grazing = 24*Math.exp(-1.55*(v-.28*u)**2)*(1-along)
        light=(68*beam+107*diffuse+52*scattered+grazing)*falloff*(1+patches+streaks)
      } else {
        const reflection = .44*Math.exp(-5.2*u*u)+.47*Math.exp(-.8*u*u)+.16
        const ragged= n(x*.017,y*.31)+n(x*.03,y*.42)
        light=(50*reflection + 14*Math.exp(-20*floor))*falloff*(1+ragged*.27)
      }
      const dust = grain*5+gravel*6+grit*3
      const L = Math.max(0,light*rough)
      p[k++]=ambient+L*1.16+dust
      p[k++]=ambient*.93+L*(.86+clamp((L-75)/160)*.115)+dust
      p[k++]=ambient*.85+L*(.59+clamp((L-75)/160)*.17)+dust
      p[k++]=255
    }
  }
  ctx.putImageData(px,0,0)
}

function podium(ctx,{cx,height,baseY,vertical}) {
  const radius = height*(.635-.101*vertical)
  const tilt = .145+.25*vertical
  const depth=.187
  ctx.save()
  ctx.translate(cx,baseY)
  ctx.scale(radius,radius)
  pool(ctx,.07,depth,1.49,tilt*1.36,['#000','#040301f0','#06060500'])
  pool(ctx,-.52,depth+.05,1.48,tilt*1.2,['#030201d9','#04040300'])
  const metal = ['#3e3020','#b68e50','#564028','#271f18','#5d4123','#f1c17d','#6f4e2f','#d9a865','#47301b']
  const stone = ['#0e0d0d','#24211d','#131210','#0d0c0c','#171614','#211e1a','#34302a','#191511']
  function ellipse(r,y,fill) {
    ctx.beginPath()
    ctx.ellipse(0,y,r,tilt*r,0,0,Math.PI*2)
    ctx.fillStyle=fill
    ctx.fill()
  }
  function cylinder(r,y,depth,colors) {
    const g = stops(ctx.createLinearGradient(-r,0,r,0),colors)
    ellipse(r,y+depth,g)
    ctx.fillStyle=g
    ctx.fillRect(-r,y,r*2,depth+.0001)
    ellipse(r,y,g)
  }
  cylinder(.968,depth-.045,.04,['#060504','#191510','#0c0b0a','#443425','#090909'])
  cylinder(.984,depth-.059,.013,metal)
  cylinder(1,.01,depth-.067,stone)
  cylinder(.995,.003,.012,metal)
  cylinder(1,0,.007,['#1a1714','#75695a','#292521','#5b4c39','#171513','#8b7353'])
  ellipse(.995,0,stops(ctx.createLinearGradient(-1,-.128,.8,.16),
    ['#292724','#42403a','#35332e','#5a5042','#b5976c']))
  pool(ctx,-.08,-.01,.76,tilt*.82,['#070707b2','#0c0b0966','#0a090800'])
  ctx.lineWidth=.003
  ctx.strokeStyle='#d6b78173'
  ctx.beginPath();ctx.ellipse(0,0,.886,tilt*.886,0,0,Math.PI*2);ctx.stroke()
  ctx.strokeStyle='#14130f99'
  ctx.beginPath();ctx.ellipse(0,0,.879,tilt*.879,0,0,Math.PI*2);ctx.stroke()
  pool(ctx,.67,tilt*.74,.29,.018,['#ffe6bb61','#e49b4c00'],-tilt*.9)
  ctx.restore()
}

export function drawRoom(container, s) {
  const {w,h,wx,cx,cy,horizon,scale,height} = s
  const ctx=surface(container.querySelector('#room'),w,h,scale)
  plaster(ctx,s)
  ctx.fillStyle='#06040085'
  ctx.fillRect(0,horizon,w,.8)
  const base=ctx.createLinearGradient(0,horizon-1,0,horizon+6)
  ctx.fillStyle=stops(base,['#100c096b','#150e0600'])
  ctx.fillRect(0,horizon,w,6)
  podium(ctx,s)
  const band = Math.max(0,Math.floor((s.baseY-.24*height)*scale))
  const stone = ctx.getImageData(0,band,ctx.canvas.width,ctx.canvas.height-band)
  const grains = randomSequence(906)
  for (let i=0;i<stone.data.length;i+=4) {
    const delta = (grains()-.5)*Math.min(stone.data[i]*.24,18)
    for(let c=i;c<i+3;c++) stone.data[c]+=delta
  }
  ctx.putImageData(stone,0,band)

  const air = surface(container.querySelector('#air'),w,h,scale)
  pool(air,cx,cy,height*.86,height*.9,['#ffcf7b0a','#fcbc6b00'])
  const random=randomSequence(7812)
  for (let i=0;i<Math.min(w*h*.00038,440);i++){
    const x=random()*w, y=random()*h
    const distance=Math.abs(y-cy-.18*(x-cx))/height
    const a = clamp(.93-distance)*random()*.51*clamp((wx-x)/height+.09)
    if (a<.022||y>horizon) continue
    const r=.35+random()**4*1.06
    air.fillStyle='rgba(255,228,185,'+a+')'
    air.beginPath();air.arc(x,y,r,0,Math.PI*2);air.fill()
    if (r>1) pool(air,x,y,4*r,4*r,['rgba(255,204,146,'+(a*.4)+')','#d38c3e00'])
  }
}
