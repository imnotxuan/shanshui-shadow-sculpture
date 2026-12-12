import {blocks, projectShadow, size} from './sculpture.mjs'
import {stageLayout,drawRoom,surface} from './studio.mjs'
import {createMetal} from './metal.mjs'

const get = id => document.getElementById(id)
const gallery=get('gallery'), stage=get('stage')
const range=get('angle'), play=get('play'), expand=get('expand')
const start=get('start'), end=get('end'), gauge=range.parentElement
const ticks=gauge.querySelector('.ticks'), readout=gauge.querySelector('output')
for (let i=0;i<=40;i++) ticks.append(document.createElement('i'))
const shade=get('shade'), metal=get('metal')
let renderer=createMetal(metal)
if (!renderer) renderer=(await import('./software.mjs')).softwareMetal(metal)
let s,shadow,frame,resizeFrame
let degrees=0, motion=null
const limit=v=>Math.max(0,Math.min(90,v))
const reduceMotion=matchMedia('(prefers-reduced-motion: reduce)')

function drawShadow(angle) {
  shadow.clearRect(s.wx-s.height,s.wy-s.height,s.height*2,s.height*2)
  shadow.beginPath()
  for (const b of blocks) {
    const {left,right}=projectShadow(b,angle)
    const top=b.y-size/2, bottom=top+b.h
    shadow.moveTo(...s.wall(left,top))
    shadow.lineTo(...s.wall(right,top))
    shadow.lineTo(...s.wall(right,bottom))
    shadow.lineTo(...s.wall(left,bottom))
    shadow.closePath()
  }
  shadow.fillStyle='#241e1b'
  shadow.fill()
}
function paint(value) {
  degrees=limit(value)
  const angle=degrees*Math.PI/180
  drawShadow(angle)
  renderer.draw(s,angle)
  range.value=degrees
  range.setAttribute('aria-valuetext',Math.round(degrees)+' 度')
  gauge.style.setProperty('--pos',(degrees/90*100)+'%')
  const text=Math.round(degrees)+'°'
  if (readout.value!==text) readout.value=text
  start.setAttribute('aria-pressed',degrees===0)
  end.setAttribute('aria-pressed',degrees===90)
}

function resize() {
  s=stageLayout(stage.clientWidth,stage.clientHeight,window.devicePixelRatio)
  drawRoom(stage,s)
  shadow=surface(shade,s.w,s.h,s.scale)
  shade.style.filter='blur('+Math.max(.95,s.height*.0058)+'px)'
  renderer.resize(s)
  paint(degrees)
}
resize()
window.addEventListener('resize',()=>{
  cancelAnimationFrame(resizeFrame)
  resizeFrame=requestAnimationFrame(resize)
})
metal.addEventListener('webglcontextlost',e=>e.preventDefault())
metal.addEventListener('webglcontextrestored',()=>{
  renderer=createMetal(metal)
  renderer.resize(s)
  paint(degrees)
})

function setPlaying(state) {
  play.setAttribute('aria-pressed',state)
  const text=state?'暂停旋转':'自动旋转'
  play.querySelector('.action').textContent=text
  play.setAttribute('aria-label',text)
  play.title=text+' (空格)'
}
function stop() {
  cancelAnimationFrame(frame)
  motion=null
  setPlaying(false)
}
function animate(time) {
  if (time < motion.begin) { frame=requestAnimationFrame(animate);return }
  const t=Math.min(1,(time-motion.begin)/motion.duration)
  const eased=.5-.5*Math.cos(Math.PI*t)
  paint(motion.from+(motion.to-motion.from)*eased)
  if (t===1) {
    if (!motion.repeat) { stop();return }
    motion={from:degrees,to:90-degrees,begin:time+2000,duration:4750,repeat:true}
  }
  frame=requestAnimationFrame(animate)
}
function turn(to,repeat=false) {
  stop()
  if (!repeat && (degrees===to||reduceMotion.matches)) return paint(to)
  const delta=Math.abs(to-degrees)/90
  motion={from:degrees,to,repeat,begin:performance.now(),
    duration: repeat ? Math.max(650,delta*4750) : 220+delta*1280}
  setPlaying(repeat)
  frame=requestAnimationFrame(animate)
}
function togglePlay() {
  if (motion?.repeat) stop()
  else turn(degrees>=89?0:90,true)
}
play.onclick=togglePlay
start.onclick=()=>turn(0)
end.onclick=()=>turn(90)
range.addEventListener('pointerdown',stop)
range.addEventListener('input',()=>{stop();paint(Number(range.value))})

let drag
stage.addEventListener('pointerdown',e=>{
  if (!e.isPrimary || e.button!==0) return
  stop()
  stage.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,degrees}
})
stage.addEventListener('pointermove',e=>{
  if (e.pointerId!==drag?.id) return
  const delta=(e.clientX-drag.x)*90/Math.min(s.w*.57,s.height*1.5)
  let value=drag.degrees+delta
  if (drag.degrees===0) value=Math.abs(delta)
  if (drag.degrees===90) value=90-Math.abs(delta)
  paint(value)
})
stage.addEventListener('lostpointercapture',e=>{
  if(e.pointerId!==drag?.id) return
  drag=null
  if(degrees<4 || degrees>86) turn(degrees<4?0:90)
})

let restTimer
function showControls(){
  gallery.classList.remove('resting')
  clearTimeout(restTimer)
  if(gallery.classList.contains('expanded')) restTimer=setTimeout(()=>gallery.classList.add('resting'),2600)
}
function fullState(active) {
  gallery.classList.toggle('expanded',active)
  expand.title=(active?'退出全屏':'进入全屏')+' (F)'
  expand.setAttribute('aria-label',active?'退出全屏':'进入全屏')
  showControls()
}
async function fullscreen() {
  expand.blur()
  if (document.fullscreenElement) return document.exitFullscreen()
  if (gallery.classList.contains('expanded')) return fullState(false)
  if (!document.fullscreenEnabled) return fullState(true)
  try { await gallery.requestFullscreen() }
  catch (err) {
    if (err.name!=='TypeError' && err.name!=='NotAllowedError') throw err
    fullState(true)
  }
}
expand.onclick=fullscreen
document.addEventListener('fullscreenchange',()=>fullState(!!document.fullscreenElement))
for(const event of ['pointermove','pointerdown','focusin']) gallery.addEventListener(event,showControls)
document.addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey) return
  showControls()
  if (e.code==='Space') {
    e.preventDefault()
    if(!e.repeat) togglePlay()
  } else if (e.code==='KeyF'&&!e.repeat) fullscreen()
  else if (e.key==='Escape'&&!document.fullscreenElement) fullState(false)
  else if (e.key==='Home'||e.key==='End') { e.preventDefault();turn(e.key==='Home'?0:90) }
  else if (['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault()
    stop()
    paint(Math.round(degrees)+(e.key==='ArrowRight'?1:-1))
  }
})
