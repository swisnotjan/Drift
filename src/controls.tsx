import {useState,useRef} from 'react'
import {Slider} from './slider'
import { converter,formatHex } from 'culori'
import {devices,type Design,type Dimensions,type Stop,type Theme} from './presets'
import {sample} from './render'
import {haptic} from '@mxerf/tappt'
import icons from './mage.json'

// Local subset of Mage Icons (mageicons.com, Apache-2.0).
export function Icon({name,className}:{name:keyof typeof icons,className?:string}){
  return <svg className={className} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{__html:icons[name]}}/>
}
export function attach(el:HTMLButtonElement|null){
  if(el)return haptic.attach(el,{kind:'selection'})
}
export function tap(){
  haptic.selection()
}
export function success(){
  if(haptic.getBackend()!=='ios-switch')haptic.notify('success')
}
type Props={d:Design,patch:(part:Partial<Design>)=>void}
export function Grain({d,patch}:Props){
  return <>
    <Slider name="Amount" value={d.amount} set={amount=>patch({amount})}/>
    <Slider name="Size" min={1} max={8} step={.1} unit=" px" value={d.size} set={size=>patch({size})}/>
    <Slider name="Softness" value={d.softness} set={softness=>patch({softness})}/>
  </>
}

const hsl=converter('hsl')
function Picker({color,change,done}:{color:string,done:()=>void,change:(hex:string)=>void}){
  const c=hsl(color)!
  const [values,set]=useState([Math.round(c.h??0),Math.round(c.s*100),Math.round(c.l*100)])
  const [h,s,l]=values
  const [raw,write]=useState(color.toUpperCase())
  function update(h:number,s:number,l:number){
    const hex=formatHex({mode:'hsl',h,s:s/100,l:l/100}).toUpperCase()
    set([h,s,l]);change(hex);write(hex)
  }
  return <>
    <div className="line"><label className="hex"><i style={{background:color}}/>Hex
      <input aria-label="Hex" value={raw} maxLength={7} spellCheck={false} onFocus={e=>e.target.select()}
      onBlur={()=>write(color.toUpperCase())} onChange={e=>{
        const text=e.target.value.toUpperCase()
        write(text)
        if(/^#?[A-F0-9]{6}$/.test(text)){
          const hex='#'+text.replace('#','')
          const c=hsl(hex)!
          set([Math.round(c.h??0),Math.round(c.s*100),Math.round(c.l*100)])
          change(hex)
        }
      }}/>
    </label><button aria-label="Done" ref={attach} onClick={done}><Icon name="check"/></button></div>
    <Slider name="Hue" max={360} unit="°" value={h} set={v=>update(v,s,l)}
      background="linear-gradient(90deg,#ff5959,#ffec55,#51ef70,#4afaff,#566bff,#f452ff,#ff5959)"/>
    <Slider name="Saturation" value={s} set={v=>update(h,v,l)}
      background={`linear-gradient(90deg,#888,hsl(${h} 100% 50%))`}/>
    <Slider name="Lightness" value={l} set={v=>update(h,s,v)}
      background={`linear-gradient(90deg,black,hsl(${h} ${s}% 50%),white)`}/>
  </>
}
export function rampCSS(d:Design,angle=180-d.angle){
  const modern=CSS.supports('color','color-mix(in oklab,red,blue)')
  const stops=d.stops.flatMap((s,i)=>{
    const next=d.stops[i+1]
    const extra=modern&&next&&s.curve?s.curve.map((f,j,curve)=>{
      const position=s.at+(next.at-s.at)*(j+1)/(curve.length+1)
      return 'color-mix(in oklab,'+s.hex+','+next.hex+' '+f*100+'%) '+position+'%'
    }):[]
    return [s.hex+' '+s.at+'%',...extra]
  })
  return 'linear-gradient('+angle+'deg'+(modern?' in oklab,':',')+stops.join(',')+')'
}
// Keep the dragged stop under the pointer. Only shift a neighbour for exact collisions.
function relocated(source:Stop[],id:string,at:number){
  const next=source.map(s=>s.id===id?{...s,at}:s)
  const used=new Set([at])
  // Reserve all unaffected positions before resolving the collision.
  const collision=next.find(s=>s.id!==id&&s.at===at)
  for(const s of next)used.add(s.at)
  if(collision){
    const origin=source.find(s=>s.id===id)!.at
    const direction=origin<at?-1:1
    for(let d=1;d<=100;d++){
      const slot=[at+d*direction,at-d*direction].find(v=>v>=0&&v<=100&&!used.has(v))
      if(slot!==undefined){next[next.indexOf(collision)]={...collision,at:slot};break}
    }
  }
  return next.sort((a,b)=>a.at-b.at)
}

export function Colors({d,patch,editing,edit,revision}:Props & {editing:boolean,edit:(v:boolean)=>void,revision:number}){
  const {stops}=d
  const [picked,select]=useState(stops[0].id)
  const current=stops.find(s=>s.id===picked)??stops[0]
  const index=stops.indexOf(current)
  const strip=useRef<HTMLDivElement>(null)
  const drag=useRef({x:0,at:0,moved:false,source:stops,id:'',pointer:-1})
  function update(hex:string){
    if(hex!==current.hex)patch({stops:stops.map(s=>s===current?{...s,hex}:s)})
  }
  function add(){
    const positions=[0,...stops.map(s=>s.at),100]
    const gaps=positions.slice(1).map((v,i)=>v-positions[i])
    let i=index+1
    if(gaps[i]<20) i=gaps.indexOf(Math.max(...gaps))
    const at=Math.round(positions[i]+gaps[i]/2)
    const next=stops.slice()
    if(i>0)next[i-1]={...next[i-1],curve:undefined}
    next.splice(i,0,{at,id:crypto.randomUUID(),hex:sample(stops,at)})
    patch({stops:next});select(next[i].id);edit(true)
  }
  return <>
    <div className="stopRail">
      <div className="stopTrack" ref={strip} style={{background:rampCSS(d,90)}}
        onPointerMove={e=>{
          const g=drag.current
          if(e.pointerId!==g.pointer||!e.currentTarget.hasPointerCapture(e.pointerId))return
          const dx=e.clientX-g.x
          if(Math.abs(dx)<4&&!g.moved)return
          g.moved=true
          const at=Math.round(Math.min(100,Math.max(0,g.at+100*dx/e.currentTarget.clientWidth)))
          if(at!==stops.find(s=>s.id===g.id)?.at)patch({stops:relocated(g.source,g.id,at)})
        }}
        onPointerUp={e=>{
          if(e.pointerId===drag.current.pointer&&!drag.current.moved){edit(true);tap()}
          drag.current.pointer=-1
        }}
        onPointerCancel={()=>{drag.current.pointer=-1}}>
        {stops.map((s,i)=><button key={s.id} data-at={s.at} style={{left:s.at+'%',zIndex:i===index?3:1,
          width:'min(42px,'+Math.min(s.at-(stops[i-1]?.at??-100),(stops[i+1]?.at??200)-s.at)+'%)'}}
          aria-label={'Color '+(i+1)} aria-pressed={i===index}
          onPointerDown={e=>{
            if(!e.isPrimary)return
            strip.current!.setPointerCapture(e.pointerId)
            drag.current={x:e.clientX,at:s.at,moved:false,source:stops,id:s.id,pointer:e.pointerId}
            select(s.id)
          }}
          onClick={e=>{if(e.detail===0){select(s.id);edit(true);tap()}}}
          onKeyDown={e=>{
            if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
              e.preventDefault();select(s.id)
              const at=Math.max(0,Math.min(100,s.at+(e.key==='ArrowRight'?1:-1)))
              if(at!==s.at)patch({stops:relocated(stops,s.id,at)})
            }
          }}>
          <i style={{background:s.hex}}/>
        </button>)}
      </div>
    </div>
    {!editing&&<div className="swatchbar">
      <button ref={attach} className="colorValue" onClick={()=>edit(true)}><i style={{background:current.hex}}/>{current.hex}</button>
        <button ref={attach} aria-label="Remove color" disabled={stops.length<=2} onClick={()=>{
          patch({stops:stops.filter((_,i)=>i!==index)});select(stops[index?index-1:1].id)
        }}><Icon name="minus"/></button>
        <button ref={attach} aria-label="Add color" disabled={stops.length>=12} onClick={add}><Icon name="plus"/></button>
        <button ref={attach} aria-label="Reverse colors" onClick={()=>{
          patch({stops:stops.map((s,i)=>({...s,at:100-s.at,curve:stops[i-1]?.curve?.map(f=>1-f).reverse()})).reverse()})
        }}><Icon name="exchange-a"/></button>
    </div>}
    {editing&&<Picker key={current.id+revision} color={current.hex} done={()=>edit(false)} change={update}/>}
  </>
}

export function DeviceMenu({device,auto,custom,choose,close,theme,setTheme}:{
  theme:Theme,setTheme:(t:Theme)=>void
  device:string,auto:Dimensions,custom:Dimensions,choose:(name:string,custom?:Dimensions)=>void,close:()=>void
}){
  const [fields,update]=useState(custom.map(String))
  const [w,h]=fields.map(Number)
  const valid=[w,h].every(n=>Number.isInteger(n)&&n>=1&&n<=8192)&&w*h<=16777216
  return <section className="menu glass" role="dialog" aria-label="Wallpaper size">
    <div className="menuhead">Size<button ref={attach} onClick={close} aria-label="Close"><Icon name="multiply"/></button></div>
    <div className="theme">Theme{(['Auto','Light','Dark'] as const).map(t=>
      <button ref={attach} key={t} aria-label={t+' theme'} aria-pressed={theme===t} onClick={()=>setTheme(t)}>{t}</button>)}</div>
    <div className="options">
      {Object.entries({Auto:auto,...devices}).map(([name,size])=>
        <button ref={attach} key={name} onClick={()=>choose(name)} aria-pressed={device===name}>
          {name}<small>{size.join(' × ')}</small>{device===name&&<Icon name="check"/>}
        </button>)}
    </div>
    <form onSubmit={e=>{e.preventDefault();if(valid)choose('Custom',[w,h])}}>
      Custom
      {fields.map((v,i)=><input key={i} aria-label={i?'Height':'Width'} inputMode="numeric" value={v}
        onChange={e=>update(fields.map((f,j)=>i===j?e.target.value.replace(/\D/g,'').slice(0,4):f))}/>)}
      <button ref={attach} disabled={!valid} aria-label="Apply custom size"><Icon name="check"/></button>
    </form>
    {!valid&&<small>Up to 8192 px per side and 16 MP total.</small>}
  </section>
}
