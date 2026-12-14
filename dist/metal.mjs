import { size, worldMatrixFromLight } from './sculpture.mjs'

// 纯刚体 WebGL2 实例化渲染器：支持任意 SO(3) 360° 球心旋转与 3D 体素环境光遮蔽。
const vertexSource = `#version 300 es
layout(location=0) in vec3 corner;
layout(location=1) in vec3 face;
layout(location=2) in vec3 center;
layout(location=3) in vec3 dimensions;
layout(location=4) in float tint;
uniform mat3 basis;
uniform float tilt;
uniform float extent;
uniform float lens;
uniform float units;
out vec3 point;
out vec3 relative;
out vec3 view;
flat out vec3 normal;
flat out vec3 radii;
flat out float tone;
void main(){
  radii=dimensions*0.5;
  relative=radii*corner;
  point=center+relative;
  tone=tint;
  normal=face;
  vec3 p=point/units;
  vec3 world=basis*p;
  float c=cos(tilt), s=sin(tilt);
  float depth=world.z*c-world.y*s;
  view=vec3(0.,-s*lens,c*lens)-world;
  gl_Position=vec4(world.x/extent,-(world.y*c+world.z*s)/extent,-depth,1.-depth/lens);
}`

// 低饱和灰绿釉陶瓷着色：克制侧光 + 清晰块体自遮挡与倒角厚度 + 右侧纸幕暖色微弱回光，无塑料反光或喧宾夺主的高光。
const fragmentSource = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform mat3 basis;
uniform vec3 ray;
uniform vec3 glazeA;
uniform vec3 glazeB;
uniform float units;
uniform sampler3D occupancy;
in vec3 point;
in vec3 relative;
in vec3 view;
flat in vec3 normal;
flat in vec3 radii;
flat in float tone;
out vec4 color;

float rand(vec2 v) {
  vec3 p = fract(vec3(v.xyx) * vec3(.1031,.1030,.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float mass(float d, float lod){
  return textureLod(occupancy,(point + normal*d)/units+.5,lod).r;
}
float sheen(float distance,float sharpness) {
  return exp2(-sharpness*distance*distance);
}
void main(){
  vec3 margin=radii-abs(relative)+abs(normal)*100.;
  float edge=min(margin.x,min(margin.y,margin.z));
  vec3 bevel=clamp(1.-margin/.36,0.,1.)*sign(relative);
  vec3 n=normalize(normal+bevel);
  vec3 N=normalize(basis*n);
  vec3 V=normalize(view);
  vec3 R=reflect(-V,N);

  float occ=mass(1.3,1.)*.92+mass(3.2,2.2)*.78+mass(7.5,3.55)*.68+mass(14.,4.4)*.48;
  float ao=exp(-occ*.96);
  float facing=max(dot(n,ray),0.);
  float visibility=1.;
  if(facing>.001) {
    for (int i=1;i<=8;i++) {
      float stepSize=float(i*i)*1.6;
      vec3 at=(point+normal*.6+ray*stepSize)/units+.5;
      if(any(lessThan(at,vec3(0)))||any(greaterThan(at,vec3(1)))) break;
      visibility*=1.-textureLod(occupancy,at,log2(float(i))+.35).r*.94;
    }
  }

  float stamp=rand(floor(gl_FragCoord.xy));
  float ceramic=rand(vec2(floor(point.y*10.+point.x*.08),floor(tone*370.)));
  float grain=(ceramic*.026+stamp*.018-.022);

  float yaw=atan(R.x,R.z)+.18*(tone-.5)+grain*.16;
  float satinBand=sheen(yaw-1.05,4.8)+sheen(yaw+.62,8.5)*.45;
  float glazeSpec=sheen(yaw-1.36,72.)*.55;

  float sky=smoothstep(-.22,.92,-N.y);
  float leftKey=max(0.,-N.x*.65+N.z*.76);
  float paperBounce=max(0.,N.x*.88+N.z*.32)*smoothstep(-.3,.8,N.x);
  float sun=facing*visibility;
  float fresnel=pow(1.-abs(dot(N,V)),3.0);
  float lip=1.-smoothstep(.04,.34,edge);

  vec3 base=mix(glazeA,glazeB,.16+tone*.54);
  vec3 deepGlaze=mix(glazeA*vec3(.30,.34,.33),vec3(.13,.15,.15),.32);

  float lit=.18+.56*sun+.22*sky+.14*leftKey;
  float shaded=mix(.32,1.0,ao);
  vec3 diffuse=mix(deepGlaze,base,clamp(lit*shaded,.04,1.))*(.74+.32*lit);

  // 右侧暖白纸幕的微弱漫反射回光，勾出深灰背景下的右侧轮廓厚度
  vec3 bounce=vec3(.92,.89,.82)*paperBounce*.11*(.45+.55*ao);
  // 克制的哑光陶瓷缎面高光与倒角细线
  vec3 spec=vec3(.93,.94,.91)*(.09*satinBand+.14*glazeSpec)*(.34+.66*ao)*(.45+.55*sun);
  vec3 rim=mix(glazeB,vec3(.88,.89,.85),.38)*(fresnel*.15+lip*(.09+.17*ao)*(.48+.52*sky));
  vec3 keyWarm=vec3(.97,.95,.90)*sun*.08*(.4+.6*ao);

  vec3 rgb=diffuse+bounce+spec+rim+keyWarm+grain*.04;
  color=vec4(clamp(rgb,0.,1.),1.);
}`

function compile(gl, type, source) {
  const shader = gl.createShader(type)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
  return shader
}

function cube() {
  const vertices = []
  for (let axis = 0; axis < 3; axis++) for (const sign of [-1, 1]) {
    const normal = [0, 0, 0]
    normal[axis] = sign
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const corner = normal.slice()
      corner[(axis + 1) % 3] = a
      corner[(axis + 2) % 3] = b
      vertices.push(...corner, ...normal)
    }
  }
  return vertices
}

export function createMetal(canvas, initialWork) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'low-power' })
  if (!gl) return null
  const program = gl.createProgram()
  gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, vertexSource))
  gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)

  function bind(buffer, data, first, components, divisor) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, data instanceof Float32Array ? data : new Float32Array(data), gl.STATIC_DRAW)
    const stride = 4 * components.reduce((x, y) => x + y)
    let offset = 0
    for (let i = 0; i < components.length; i++) {
      const location = first + i
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, components[i], gl.FLOAT, false, stride, offset)
      gl.vertexAttribDivisor(location, divisor)
      offset += 4 * components[i]
    }
  }

  bind(gl.createBuffer(), cube(), 0, [3, 3], 0)
  const instanceBuf = gl.createBuffer()
  const occTex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_3D, occTex)
  gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
    gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE)
  }

  const params = Object.fromEntries(
    ['tilt', 'basis', 'ray', 'glazeA', 'glazeB', 'extent', 'lens', 'units'].map(name =>
      [name, gl.getUniformLocation(program, name)])
  )
  gl.uniform1f(params.units, size)
  const extent = 0.94
  gl.uniform1f(params.extent, extent)

  const field = new Uint8Array(size ** 3)
  let count = 0

  function setWork(work) {
    const blocks = work.blocks
    count = blocks.length
    const packed = new Float32Array(count * 7)
    for (let i = 0; i < count; i++) {
      const { x, y, z, w, h, d, tone } = blocks[i]
      const o = i * 7
      packed[o] = x + (w - size) * 0.5
      packed[o + 1] = y + (h - size) * 0.5
      packed[o + 2] = z + (d - size) * 0.5
      packed[o + 3] = w
      packed[o + 4] = h
      packed[o + 5] = d
      packed[o + 6] = tone
    }
    bind(instanceBuf, packed, 2, [3, 3, 1], 1)

    field.fill(0)
    for (const { x, y, z, w, h, d } of blocks) {
      const x0 = Math.max(0, Math.floor(x)), x1 = Math.min(size, Math.ceil(x + w))
      const y0 = Math.max(0, Math.floor(y)), y1 = Math.min(size, Math.ceil(y + h))
      const z0 = Math.max(0, Math.floor(z)), z1 = Math.min(size, Math.ceil(z + d))
      for (let k = z0; k < z1; ++k) for (let j = y0; j < y1; ++j) {
        const start = (k * size + j) * size
        field.fill(255, start + x0, start + x1)
      }
    }
    gl.bindTexture(gl.TEXTURE_3D, occTex)
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, size, size, size, 0, gl.RED, gl.UNSIGNED_BYTE, field)
    gl.generateMipmap(gl.TEXTURE_3D)
    gl.uniform3fv(params.glazeA, work.theme.glazeA)
    gl.uniform3fv(params.glazeB, work.theme.glazeB)
  }

  setWork(initialWork)

  return {
    setWork,
    resize(s) {
      const side = s.height * 2 * extent
      canvas.width = canvas.height = Math.round(side * s.scale)
      Object.assign(canvas.style, {
        width: side + 'px', height: side + 'px',
        left: s.cx - side / 2 + 'px', top: s.cy - side / 2 + 'px'
      })
      gl.viewport(0, 0, canvas.width, canvas.height)
      gl.uniform1f(params.tilt, s.tilt)
      gl.uniform1f(params.lens, s.focal / s.height)
    },
    draw(s, lightMat) {
      const W = worldMatrixFromLight(lightMat, s.beta)
      gl.uniformMatrix3fv(params.basis, true, W)
      gl.uniform3f(params.ray, lightMat[6], lightMat[7], lightMat[8])
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count)
    }
  }
}
