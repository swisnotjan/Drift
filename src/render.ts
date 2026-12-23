import { converter, clampChroma, formatHex } from 'culori'
import type { Design, Stop, Dimensions } from './presets'

const lab = converter('oklab'), rgb = converter('rgb')
const N = 2048
// Curve samples describe progress within each segment, independent of its length.
function progress(t:number,curve?:number[]){
  if(!curve?.length)return t
  const x=t*(curve.length+1), i=Math.min(curve.length,Math.floor(x))
  const a=curve[i-1]??0,b=curve[i]??1
  return a+(b-a)*(x-i)
}
const ramps=new WeakMap<Stop[],Float32Array>()
export function palette(stops: Stop[]) {
  const cached=ramps.get(stops)
  if(cached)return cached
  const points = stops.map(s=>({...lab(s.hex)!,at:s.at/100}))
  const data = new Float32Array(N*4)
  let k=1
  for(let i=0;i<N;i++){
    const u=i/(N-1)
    while(k<points.length-1 && u>points[k].at) k++
    const a=points[k-1], b=points[k]
    const f=progress(Math.max(0,Math.min(1,(u-a.at)/(b.at-a.at))),stops[k-1].curve)
    const c={mode:'oklab' as const,l:a.l+f*(b.l-a.l),a:a.a+f*(b.a-a.a),b:a.b+f*(b.b-a.b)}
    const col=rgb(c)
    const {r,g,b:blue}=Math.min(col.r,col.g,col.b)>=-1e-6&&Math.max(col.r,col.g,col.b)<=1.000001?col:rgb(clampChroma(c,'oklch'))
    data[4*i]=r*255
    data[4*i+1]=g*255
    data[4*i+2]=blue*255
  }
  ramps.set(stops,data)
  return data
}
export function sample(stops: Stop[],at:number){
  const i=Math.round(at/100*(N-1))*4, p=palette(stops)
  return formatHex({mode:'rgb',r:p[i]/255,g:p[i+1]/255,b:p[i+2]/255})
}

function hash(x:number,y:number){
  let h=Math.imul(x,1597334677)^Math.imul(y,3812015801)
  h=Math.imul(h^(h>>>16),2246822519)
  h=Math.imul(h^(h>>>13),3266489917)
  return ((h^(h>>>16))>>>0)/4294967296-.5
}
function params(d:Design,[w,h]:Dimensions){
  const a=d.angle*Math.PI/180, x=Math.sin(a), y=Math.cos(a)
  const span=Math.abs(x)*w+Math.abs(y)*h
  return [x/span,y/span,d.amount*.72,d.size,d.softness/100]
}

// Pixel coordinates always refer to the target image, including on scaled previews.
export function pixels(d:Design,target:Dimensions, w:number,h:number,p:Float32Array){
  const [dx,dy,amp,size,s]=params(d,target)
  const data=new Uint8ClampedArray(w*h*4)
  let j=0
  for(let row=0;row<h;row++){
    const y=(row+.5)*target[1]/h, v=y/size-.25, iy=Math.floor(v)
    const b=(v-iy)*s+(v-iy>=.5?1-s:0)
    for(let col=0;col<w;col++){
      const x=(col+.5)*target[0]/w, u=x/size-.25, ix=Math.floor(u)
      const a=(u-ix)*s+(u-ix>=.5?1-s:0)
      const grain=(1-b)*((1-a)*hash(ix,iy)+a*hash(ix+1,iy))+b*((1-a)*hash(ix,iy+1)+a*hash(ix+1,iy+1))
      const noise=amp*grain+hash(Math.floor(x)+101,Math.floor(y)+19)
      const t=Math.max(0,Math.min(N-1,.5*(N-1)+(N-1)*((x-target[0]/2)*dx+(y-target[1]/2)*dy)))
      const i=Math.min(N-2,Math.floor(t)), f=t-i
      for(let c=0;c<3;c++) data[j++]=p[4*i+c]*(1-f)+p[4*i+4+c]*f+noise
      data[j++]=255
    }
  }
  return new ImageData(data,w,h)
}

function gpu(canvas:HTMLCanvasElement){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false})
  if(!gl) return
  const program=gl.createProgram()!
  function compile(kind:number,src:string){
    const sh=gl!.createShader(kind)!
    gl!.shaderSource(sh,'#version 300 es\n'+src)
    gl!.compileShader(sh)
    if(!gl!.getShaderParameter(sh,gl!.COMPILE_STATUS)) throw Error(gl!.getShaderInfoLog(sh)!)
    gl!.attachShader(program,sh)
    gl!.deleteShader(sh)
  }
  compile(gl.VERTEX_SHADER,`out vec2 uv;
    void main(){
      vec2 p=vec2(gl_VertexID==1?2.:0.,gl_VertexID==2?2.:0.);
      gl_Position=vec4(p*2.-1.,0.,1.); uv=vec2(p.x,1.-p.y);
    }`)
  compile(gl.FRAGMENT_SHADER,`precision highp float;
    precision highp int;
    uniform highp sampler2D ramp;
    uniform vec2 target,dir;
    uniform vec3 grain;
    in vec2 uv;
    out vec4 color;
    float hash(ivec2 p){
      uint h=uint(p.x)*1597334677u ^ uint(p.y)*3812015801u;
      h=(h^(h>>16u))*2246822519u;
      h=(h^(h>>13u))*3266489917u;
      return float(h^(h>>16u))/4294967296.-.5;
    }
    void main(){
      vec2 xy=uv*target;
      float t=clamp(.5+dot(xy-.5*target,dir),0.,1.)*${N-1}.;
      int i=min(${N-2},int(t));
      vec3 base=mix(texelFetch(ramp,ivec2(i,0),0).rgb,texelFetch(ramp,ivec2(i+1,0),0).rgb,t-float(i));
      vec2 q=xy/grain.y-.25;
      ivec2 p=ivec2(floor(q));
      vec2 f=mix(step(vec2(.5),fract(q)),fract(q),grain.z);
      float n=mix(mix(hash(p),hash(p+ivec2(1,0)),f.x),mix(hash(p+ivec2(0,1)),hash(p+ivec2(1)),f.x),f.y);
      color=vec4((base+grain.x*n+hash(ivec2(xy)+ivec2(101,19)))/255.,1.);
    }`)
  gl.linkProgram(program)
  if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program)!)
  gl.useProgram(program)
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
  for(const param of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,param,gl.NEAREST)
  const loc=(name:string)=>gl.getUniformLocation(program,name)
  const dir=loc('dir'),grain=loc('grain'),target=loc('target')
  let uploaded:Float32Array|undefined
  return (d:Design,dims:Dimensions,p:Float32Array)=>{
    gl.viewport(0,0,canvas.width,canvas.height)
    const [x,y,a,z,s]=params(d,dims)
    gl.uniform2f(target,...dims)
    gl.uniform2f(dir,x,y)
    gl.uniform3f(grain,a,z,s)
    if(uploaded!==p){
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA32F,N,1,0,gl.RGBA,gl.FLOAT,p)
      uploaded=p
    }
    gl.drawArrays(gl.TRIANGLES,0,3)
  }
}

export function preview(canvas:HTMLCanvasElement){
  let draw: ReturnType<typeof gpu>
  try {draw=gpu(canvas)} catch(e){console.warn(e)}
  let last:Stop[], dest:Float32Array, shown:Float32Array, from:Float32Array, start=-1, frame=0
  return (design:Design,dims:Dimensions,animate=false)=>{
    cancelAnimationFrame(frame)
    if(last!==design.stops){
      from=shown
      start=animate && from && !matchMedia('(prefers-reduced-motion: reduce)').matches ? performance.now():-1
      last=design.stops
    }
    function render(now:number){
      dest=palette(design.stops)
      let t=start<0?1:Math.max(0,Math.min(1,(now-start)/300))
      if(t<1){
        t=1-(1-t)**3
        shown=dest.map((v,i)=>from[i]+(v-from[i])*t)
        frame=requestAnimationFrame(render)
      } else shown=dest
      const {clientWidth:w,clientHeight:h}=canvas
      const ratio=Math.min(devicePixelRatio,Math.sqrt((draw?4500000:720000)/Math.max(1,w*h)))
      const width=Math.max(1,Math.round(w*ratio)),height=Math.max(1,Math.round(h*ratio))
      if(canvas.width!==width||canvas.height!==height){ canvas.width=width;canvas.height=height }
      if(draw) draw(design,dims,shown)
      else canvas.getContext('2d')?.putImageData(pixels(design,dims,width,height,shown),0,0)
    }
    frame=requestAnimationFrame(render)
  }
}
