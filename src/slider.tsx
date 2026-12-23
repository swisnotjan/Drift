import {useRef,type PointerEvent} from 'react'
import {haptic} from '@mxerf/tappt'

type SliderProps={name:string,value:number,set:(n:number)=>void,min?:number,max?:number,step?:number,unit?:string,background?:string}
type Touch={id:number,x:number,y:number,lastX:number,lastTime:number,lastTick:number,lastPulse:number,held:number,flip:boolean,accentUntil:number}
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v))

// Local WebKit drag switch. Inspired by samdenty/ios-vibrator-pro-max.
// The switch only covers this slider and stays the native touch target.
function positionSwitch(layer:HTMLSpanElement,g:Touch,x:number,y:number,pulse:boolean){
  if(pulse)g.flip=!g.flip
  const rotation=Math.atan2(y-g.y,x-g.x)
  layer.style.cssText='width:28px;height:13px;inset:auto;top:0;left:0;direction:'+
    (pulse&&!g.flip?'ltr':'rtl')+';transform:translate('+((pulse?g.x:x)-14)+'px,'+
    ((pulse?g.y:y)-6.5)+'px) rotate('+rotation+'rad) translateX('+(pulse?0:50)+'px)'
}
export function Slider({name,value,set,min=0,max=100,step=1,unit='%',background}:SliderProps){
  const divisions=name==='Size'?7:name==='Hue'?6:4
  const track=useRef<HTMLSpanElement>(null),thumb=useRef<HTMLElement>(null)
  const layer=useRef<HTMLSpanElement>(null),gesture=useRef<Touch|null>(null)
  const ios=haptic.getBackend()==='ios-switch'
  function quantize(v:number){
    return Number(clamp(min+Math.round((v-min)/step)*step,min,max).toFixed(2))
  }
  function move(e:PointerEvent<HTMLDivElement>,down=false){
    const g=gesture.current
    if(!g||g.id!==e.pointerId)return
    const box=track.current!.getBoundingClientRect()
    const area=e.currentTarget.getBoundingClientRect()
    const x=e.clientX-area.left,y=e.clientY-area.top
    const now=performance.now()
    const speed=Math.abs(x-g.lastX)/Math.max(1,now-g.lastTime)
    const raw=clamp((e.clientX-box.left)/box.width,0,1)
    const index=Math.round(raw*divisions)
    const nearest=index/divisions
    const delta=(nearest-raw)*box.width
    const edge=raw===0||raw===1
    const capture=edge||Math.abs(delta)<=(g.held===index?10:speed>1.1?2:7)
    const snap=capture&&index!==g.held
    const next=quantize(min+(capture?nearest:raw)*(max-min))
    const traveled=Math.abs(x-g.lastTick)
    const approaching=Math.abs(delta)<25&&Math.sign(delta)===Math.sign(x-g.lastX)
    const pulse=down||(now-g.lastPulse>=60&&(snap||(!capture&&!approaching&&traveled>=16)))
    if(pulse){
      g.lastTick=x
      g.lastPulse=now
      if(!ios) {
        if(haptic.getBackend()==='vibration')navigator.vibrate(edge?19:snap?14:7)
        else if(snap)haptic.impact('light')
        else haptic.selection()
      }
    }
    if(!down&&ios&&layer.current){
      // WebKit exposes a switch detent, not intensity control. Give the
      // magnet a second edge only if the finger is still moving.
      if(snap&&pulse)g.accentUntil=now+55
      const accent=capture&&now<g.accentUntil&&now-g.lastPulse>=26
      if(accent||!capture)g.accentUntil=0
      positionSwitch(layer.current,g,x,y,pulse||accent)
    }
    if(snap&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
      const el=thumb.current!
      el.getAnimations().forEach(a=>a.cancel())
      el.animate([{translate:-delta+'px 0',scale:1},{translate:'0px 0',scale:1.13,offset:.55},{translate:'0px 0',scale:1}],
        {duration:155,easing:'cubic-bezier(.2,.82,.22,1)'})
    }
    g.held=capture?index:-1
    g.lastX=x
    g.lastTime=now
    if(next!==value)set(next)
  }
  function end(e:PointerEvent<HTMLDivElement>){
    if(gesture.current?.id!==e.pointerId)return
    gesture.current=null
    if(layer.current){
      layer.current.removeAttribute('style')
      const input=layer.current.querySelector('input')!
      input.checked=false
    }
  }
  return <div className="sliderShell"><div className={'slider'+(background?' spectrum':'')}
    onPointerDown={e=>{
      if(!e.isPrimary||e.button!==0)return
      const b=e.currentTarget.getBoundingClientRect()
      const x=e.clientX-b.left,y=e.clientY-b.top
      gesture.current={id:e.pointerId,x,y,lastX:x,lastTime:performance.now(),lastTick:x,lastPulse:0,held:-1,flip:false,accentUntil:0}
      if(!ios||e.pointerType==='mouse')e.currentTarget.setPointerCapture(e.pointerId)
      move(e,true)
    }}
    onPointerMove={e=>move(e)} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}>
    <span ref={track} className="track" style={{background}}>
      {!background&&<span className="fill" style={{width:(value-min)/(max-min)*100+'%'}}/>}
      {Array.from({length:divisions+1},(_,i)=><i key={i}/>)}
      <b ref={thumb} role="slider" tabIndex={0} aria-label={name} aria-valuemin={min} aria-valuemax={max}
        aria-valuenow={value} aria-valuetext={value+unit} style={{left:(value-min)/(max-min)*100+'%'}}
        onKeyDown={e=>{
          const commands:Record<string,number>={Home:min,End:max,ArrowLeft:value-step,ArrowDown:value-step,
            ArrowRight:value+step,ArrowUp:value+step,PageUp:value+(max-min)/divisions,PageDown:value-(max-min)/divisions}
          if(Object.hasOwn(commands,e.key)){e.preventDefault();set(quantize(commands[e.key]))}
        }}/>
    </span>
    <div><span>{name}</span><span>{value}{unit}</span></div>
    {ios&&<span className="dragSwitch" ref={layer} aria-hidden="true">
      <input type="checkbox" ref={el=>{el?.setAttribute('switch','')}} tabIndex={-1} onClick={e=>e.stopPropagation()}/>
    </span>}
  </div></div>
}
