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

// 晨光天青瓷与透润玉釉着色：柔和天光漫反射 + 方向日光自遮挡 + 瓷面微雾颗粒 + 润白边缘高光。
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
  vec3 bevel=clamp(1.-margin/.38,0.,1.)*sign(relative);
  vec3 n=normalize(normal+bevel);
  vec3 N=normalize(basis*n);
  vec3 V=normalize(view);
  vec3 R=reflect(-V,N);

  float occ=mass(1.3,1.)*.86+mass(3.2,2.2)*.72+mass(7.5,3.55)*.66+mass(14.,4.4)*.48;
  float ao=exp(-occ*.84);
  float facing=max(dot(n,ray),0.);
  float visibility=1.;
  if(facing>.001) {
    for (int i=1;i<=8;i++) {
      float stepSize=float(i*i)*1.6;
      vec3 at=(point+normal*.6+ray*stepSize)/units+.5;
      if(any(lessThan(at,vec3(0)))||any(greaterThan(at,vec3(1)))) break;
      visibility*=1.-textureLod(occupancy,at,log2(float(i))+.35).r*.92;
    }
  }

  float stamp=rand(floor(gl_FragCoord.xy));
  float ceramic=rand(vec2(floor(point.y*12.+point.x*.09),floor(tone*370.)));
  float grain=(ceramic*.042+stamp*.030-.036);

  float yaw=atan(R.x,R.z)+.24*(tone-.5)+grain*.22;
  float windowBox=sheen(yaw-1.08,5.5)+sheen(yaw+.55,9.)*.65+sheen(yaw+2.4,7.)*.48;
  float glazeSpec=sheen(yaw-1.42,110.)+.55*sheen(yaw+.72,165.);

  float sky=smoothstep(-.18,.92,-N.y);
  float groundBounce=smoothstep(.1,.95,N.y);
  float grad=clamp(.52-point.y/units,0.,1.);
  float sun=facing*visibility;
  float fresnel=pow(1.-abs(dot(N,V)),2.7);
  float lip=1.-smoothstep(.03,.32,edge);

  vec3 base=mix(glazeA,glazeB,.16+tone*.64);
  vec3 shadowTint=mix(glazeA*vec3(.54,.62,.66),vec3(.46,.57,.58),.18);

  float lit=.30+.44*sun+.32*sky+.14*max(0.,-N.x)+.08*groundBounce+.07*grad;
  float shaded=mix(.38,1.0,ao);
  vec3 diffuse=mix(shadowTint,base,clamp(lit*shaded,.06,1.))*(.80+.26*lit);

  vec3 spec=vec3(.98,.995,.99)*(.15*windowBox+.30*glazeSpec)*(.36+.64*ao);
  vec3 rim=mix(glazeB,vec3(1.,.998,.99),.60)*(fresnel*.24+lip*(.11+.23*ao)*(.62+.38*sky));
  vec3 sunKiss=vec3(1.,.99,.96)*sun*.13*(.4+.6*ao);

  vec3 rgb=diffuse+spec+rim+sunKiss+grain*.06;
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
