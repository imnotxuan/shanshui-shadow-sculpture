// 两幅手绘字样共用同一条竖轴。坐标从字框左上角开始。
const mountain = [
  [[43,0],[56,2],[60,4],[56,8],[56,87],[44,87],[44,12]],
  [[6,26],[19,29],[22,31],[18,34],[18,85],[84,85],[84,91],[18,91],[17,97],[7,100],[6,99],[7,81],[7,37]],
  [[81,23],[95,26],[98,28],[94,31],[94,97],[83,100],[81,99],[82,74],[82,34]]
]
const water = [
  [[42,0],[55,2],[60,5],[55,8],[55,87],[54,92],[51,96],[45,99],[39,100],
   [37,96],[34,93],[23,89],[23,87],[40,88],[43,87],[43,12]],
  [[4,33],[28,33],[34,27],[44,37],[38,40],[33,53],[27,63],[19,72],
   [9,80],[0,85],[0,82],[10,72],[18,61],[24,49],[28,37],[6,37]],
  [[54,16],[59,32],[65,44],[74,32],[81,17],[95,26],[90,28],[78,38],[66,47],
   [72,54],[81,62],[90,68],[100,73],[100,75],[93,77],[88,83],[82,79],
   [73,70],[66,59],[60,46],[53,22]]
]

export const size = 120
function raster(strokes) {
  return Array.from({length:size}, (_,row) => {
    const y = (row+.5)*100/size
    const line = new Uint8Array(size)
    for (const stroke of strokes) {
      const cuts = []
      let prev = stroke.at(-1)
      for (const next of stroke) {
        if ((prev[1] > y) !== (next[1] > y)) {
          const fraction = (y-prev[1])/(next[1]-prev[1])
          cuts.push(Math.round((prev[0]+fraction*(next[0]-prev[0]))*size/100))
        }
        prev = next
      }
      cuts.sort((a,b) => a-b)
      for (let i=0; i<cuts.length; i+=2) line.fill(1,cuts[i],cuts[i+1])
    }
    return line
  })
}
export const silhouettes = [raster(mountain), raster(water)]

export function randomSequence(seed) {
  return () => {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0
    return seed/4294967296
  }
}

function segment(row, random) {
  const runs = []
  for (let i=0; i<row.length; ++i) {
    if (!row[i]) continue
    const start = i
    while (row[i]) ++i
    runs.push([start,i-start])
  }
  let [start, length] = runs[Math.floor(random()*runs.length)]
  const limit = Math.floor(5 + random()*14)
  if (length>limit+2) {
    if (random()>.5) start += length-limit
    length = limit
  }
  return [start,length]
}

// 如果一侧已经盖满，下一块可以复用这一侧的笔画，另一侧则一定要增加覆盖。
// 只有两幅投影都容许时才能把金属块继续向下延伸。
function build([a,b]) {
  const random = randomSequence(852)
  const pieces = []
  for (let y=0; y<size; ++y) {
    const front = a[y].slice(), side = b[y].slice()
    if (front.includes(1) !== side.includes(1)) throw Error('字形在第 '+y+' 行不相容')
    for (const block of pieces) if (block.y+block.h>y) {
      front.fill(0, block.x, block.x+block.w)
      side.fill(0, block.z, block.z+block.d)
    }
    while (front.includes(1) || side.includes(1)) {
      const [x,w] = segment(front.includes(1)?front:a[y],random)
      const [z,d] = segment(side.includes(1)?side:b[y],random)
      const stop = Math.min(size-y, Math.floor(4+random()*18))
      let h=1
      while (h<stop && !a[y+h].subarray(x,x+w).includes(0) &&
              !b[y+h].subarray(z,z+d).includes(0)) ++h
      pieces.push({x,y,z,w,h,d, tone:random()})
      front.fill(0,x,x+w)
      side.fill(0,z,z+d)
    }
  }
  return pieces
}

export const blocks = build(silhouettes)

// 在平行光的坐标系中投影。两个端点和中途共用这一条公式。
export function projectShadow({x,z,w,d},angle) {
  const c = Math.cos(angle), s = Math.sin(angle)
  const center = (x+(w-size)/2)*c + (z+(d-size)/2)*s
  const extent = (Math.abs(c)*w+Math.abs(s)*d)/2
  return {left:center-extent, right:center+extent}
}
