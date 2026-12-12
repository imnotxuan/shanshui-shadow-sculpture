import {blocks, size} from './sculpture.mjs'

// 局部坐标的 x 和 z 分别决定正面与侧面的投影，y 轴朝下。
const vertexSource = `#version 300 es
layout(location=0) in vec3 corner;
layout(location=1) in vec3 face;
layout(location=2) in vec3 center;
layout(location=3) in vec3 dimensions;
layout(location=4) in float tint;
uniform float turn;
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
  float a=cos(turn), b=sin(turn), c=cos(tilt), s=sin(tilt);
  vec3 world=vec3(a*p.x+b*p.z,p.y,-b*p.x+a*p.z);
  float depth=world.z*c-world.y*s;
  view=vec3(0.,-s*lens,c*lens)-world;
  gl_Position=vec4(world.x/extent,-(world.y*c+world.z*s)/extent,-depth,1.-depth/lens);
}`

const fragmentSource = `#version 300 es
precision highp float;
precision highp sampler3D;
uniform float turn;
uniform float angle;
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
vec3 rotateY(vec3 v,float angle){
  float c=cos(angle),s=sin(angle);
  return vec3(v.x*c+v.z*s,v.y,-v.x*s+v.z*c);
}
float sheen(float distance,float sharpness) {
  return exp2(-sharpness*distance*distance);
}
void main(){
  // 在棱边内侧渐变法线，保留几何体的准确投影边界。
  vec3 margin=radii-abs(relative)+abs(normal)*100.;
  float edge=min(margin.x,min(margin.y,margin.z));
  vec3 bevel=clamp(1.-margin/.32,0.,1.)*sign(relative);
  vec3 n=normalize(normal+bevel);
  vec3 N=rotateY(n,turn);
  vec3 V=normalize(view);
  vec3 R=reflect(-V,N);

  float occ=mass(1.3,1.)*.89+mass(3.2,2.2)*.76+mass(7.5,3.55)*.71+mass(14.,4.4)*.52;
  float ao=exp(-occ);
  vec3 ray=vec3(-sin(angle),0.,cos(angle));
  float facing=max(dot(n,ray),0.);
  float visibility=1.;
  if(facing>.001) {
    for (int i=1;i<=8;i++) {
      float stepSize=float(i*i)*1.6;
      vec3 at=(point+normal*.6+ray*stepSize)/units+.5;
      if(any(lessThan(at,vec3(0)))||any(greaterThan(at,vec3(1)))) break;
      visibility*=1.-textureLod(occupancy,at,log2(float(i))+.35).r*.95;
    }
  }

  float warm=tone*tone;
  float stamp=rand(floor(gl_FragCoord.xy));
  float satin=rand(vec2(floor(point.y*15.+point.x*.11),floor(tone*430.)));
  float scratch=satin*.09+stamp*.065-.0775;
  float yaw=atan(R.x,R.z)+.32*(tone-.5)+scratch*.37;
  float softbox=sheen(yaw-1.21,8.)+sheen(yaw+.41,13.)*.82+sheen(yaw+2.56,9.)*.6;
  float ribbon=sheen(yaw-1.55,180.)+.6*sheen(yaw+.64,260.);
  float sky=smoothstep(.03,.9,-N.y);
  float grad=clamp(.48-point.y/units,0.,1.);
  float sun=facing*visibility;
  float reflection=(.72*softbox+.9*ribbon)*(.35+.61*grad+.18*tone);
  float glow=(.115+1.12*sky)*(.36+grad*.65);
  float side=(.1+.24*grad+.11*tone)*max(0.,N.x);
  float brightness=.05+sun*.69+glow+reflection+side;
  brightness*=.48+.73*tone;
  brightness+=.24*pow(1.-abs(dot(N,V)),3.);
  float lip=1.-smoothstep(.02,.28,edge);
  brightness=brightness*(.09+.91*ao)+lip*(.08+.51*ao)*(.38+.62*stamp)*(.63+sky);
  brightness+=scratch*(brightness+.05);
  vec3 bronze=mix(vec3(1.,.615,.28),vec3(1.,.845,.62),.16+warm*.84);
  vec3 rgb=bronze*brightness + vec3(.024,.020,.017);
  rgb+=vec3(.1,.18,.24)*smoothstep(.73,1.52,brightness);
  color=vec4(clamp(rgb,0.,1.),1.);
}`

function compile(gl, type, source) {
  const shader=gl.createShader(type)
  gl.shaderSource(shader,source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
  return shader
}

function cube() {
  const vertices=[]
  for(let axis=0;axis<3;axis++) for(const sign of [-1,1]) {
    const normal=[0,0,0]
    normal[axis]=sign
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]) {
      const corner=normal.slice()
      corner[(axis+1)%3]=a
      corner[(axis+2)%3]=b
      vertices.push(...corner,...normal)
    }
  }
  return vertices
}

export function createMetal(canvas) {
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'low-power'})
  if (!gl) return null
  const program=gl.createProgram()
  gl.attachShader(program,compile(gl,gl.VERTEX_SHADER,vertexSource))
  gl.attachShader(program,compile(gl,gl.FRAGMENT_SHADER,fragmentSource))
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program))
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  function bind(data,first,components,divisor) {
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW)
    const stride=4*components.reduce((x,y)=>x+y)
    let offset=0
    for(let i=0;i<components.length;i++){
      const location=first+i
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location,components[i],gl.FLOAT,false,stride,offset)
      gl.vertexAttribDivisor(location,divisor)
      offset+=4*components[i]
    }
  }
  bind(cube(),0,[3,3],0)
  bind(blocks.flatMap(({x,y,z,w,h,d,tone})=>
    [x+(w-size)/2,y+(h-size)/2,z+(d-size)/2,w,h,d,tone]),2,[3,3,1],1)

  // 体素密度的不同分辨率同时用于估计金属块之间的遮光和环境光。
  const field=new Uint8Array(size**3)
  for(const {x,y,z,w,h,d} of blocks){
    for(let k=z;k<z+d;++k) for(let j=y;j<y+h;++j){
      const start=(k*size+j)*size+x
      field.fill(255,start,start+w)
    }
  }
  gl.bindTexture(gl.TEXTURE_3D,gl.createTexture())
  gl.texImage3D(gl.TEXTURE_3D,0,gl.R8,size,size,size,0,gl.RED,gl.UNSIGNED_BYTE,field)
  gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T,gl.TEXTURE_WRAP_R]) {
    gl.texParameteri(gl.TEXTURE_3D,axis,gl.CLAMP_TO_EDGE)
  }
  gl.generateMipmap(gl.TEXTURE_3D)
  const params=Object.fromEntries(['tilt','turn','angle','extent','lens','units'].map(name=>
    [name,gl.getUniformLocation(program,name)]))
  gl.uniform1f(params.units,size)
  const extent=.86
  gl.uniform1f(params.extent,extent)
  return {
    resize(s) {
      const side=s.height*2*extent
      canvas.width=canvas.height=Math.round(side*s.scale)
      Object.assign(canvas.style,{width:side+'px',height:side+'px',left:s.cx-side/2+'px',top:s.cy-side/2+'px'})
      gl.viewport(0,0,canvas.width,canvas.height)
      gl.uniform1f(params.tilt,s.tilt)
      gl.uniform1f(params.lens,s.focal/s.height)
    },
    draw(s,angle) {
      gl.uniform1f(params.turn,angle-s.beta)
      gl.uniform1f(params.angle,angle)
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
      gl.drawArraysInstanced(gl.TRIANGLES,0,36,blocks.length)
    }
  }
}
