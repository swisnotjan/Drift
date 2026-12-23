import { useState,useRef,useEffect,useLayoutEffect } from 'react'
import {createRoot} from 'react-dom/client'
import {devices,presets,key,copy,selected,editDesign,type Dimensions,type Design,type Preset} from './presets'
import {preview} from './render'
import ExportWorker from './export.worker?worker&inline'
import {Colors,Grain,DeviceMenu,tap,success,Icon,attach,rampCSS} from './controls'
import {useHistory} from './history'
import './style.css'

function screenSize():Dimensions{
  return [Math.round(screen.width*devicePixelRatio),Math.round(screen.height*devicePixelRatio)]
}
function makeFile(design:Design,dims:Dimensions):Promise<File>{
  return new Promise((resolve,reject)=>{
    const worker=new ExportWorker()
    worker.onerror=e=>{worker.terminate();reject(e)}
    worker.onmessage=({data})=>{
      worker.terminate()
      try{
        const canvas=document.createElement('canvas')
        ;[canvas.width,canvas.height]=dims
        canvas.getContext('2d')!.putImageData(data,0,0)
        canvas.toBlob(blob=>{
          canvas.width=canvas.height=0
          if(blob) resolve(new File([blob],'Drift-'+dims.join('x')+'.png',{type:'image/png'}))
          else reject(Error('PNG failed'))
        })
      }catch(e){reject(e)}
    }
    worker.postMessage({design,dims})
  })
}
function download(file:File){
  const link=document.createElement('a')
  link.href=URL.createObjectURL(file)
  link.download=file.name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}

const tabs=['Presets','Colors','Grain']
function App(){
  const {state,set,begin,finish,travel,revision,canUndo,canRedo}=useHistory()
  const {active,device,custom,mine,theme}=state
  const {design}=selected(state)
  const [actions,showActions]=useState<Preset|null>(null)
  const [storageError,fail]=useState(false)
  const hold=useRef({timer:0,x:0,y:0,opened:false})
  const all=[...mine,...presets]
  const [tab,go]=useState(0),[hidden,hide]=useState(false),[folded,fold]=useState(false)
  const [menu,open]=useState(false),[status,mark]=useState('Save')
  const [viewport,resize]=useState(()=>({auto:screenSize(),w:innerWidth,h:innerHeight}))
  const dims=device==='Auto'?viewport.auto:device==='Custom'?custom:devices[device]
  const canvas=useRef<HTMLCanvasElement>(null)
  const renderer=useRef<ReturnType<typeof preview>|null>(null)
  const animate=useRef(false),drag=useRef(0),row=useRef<HTMLDivElement>(null)
  const panel=useRef<HTMLElement>(null)
  const surface=useRef<HTMLDivElement>(null)
  const [editing,setEditing]=useState(false)
  const [systemDark,setSystemDark]=useState(()=>matchMedia('(prefers-color-scheme: dark)').matches)
  useEffect(()=>{
    const mq=matchMedia('(prefers-color-scheme: dark)')
    function change(){setSystemDark(mq.matches)}
    mq.addEventListener('change',change)
    return ()=>mq.removeEventListener('change',change)
  },[])
  const scrub=useRef({x:0,left:0,moved:false})
  const shape=useRef(0)
  useLayoutEffect(()=>{
    const el=surface.current!,height=el.offsetHeight
    const previous=shape.current
    shape.current=height
    if(!previous||height===previous||folded||matchMedia('(prefers-reduced-motion: reduce)').matches)return
    // Keep the handle and tab bar on the moving upper edge, even on a quick reversal.
    const moving=el.getAnimations()
    const start=moving.length?el.getBoundingClientRect().height:previous
    const timing={duration:240,easing:'cubic-bezier(.2,.82,.22,1)'}
    moving.forEach(a=>a.cancel())
    el.animate([{transform:'scaleY('+start/height+')'},{transform:'scaleY(1)'}],timing)
    for(const node of panel.current!.querySelectorAll('nav,.handle')){
      node.getAnimations().forEach(a=>a.cancel())
      node.animate([{transform:'translateY('+(height-start)+'px)'},{transform:'translateY(0)'}],timing)
    }
  },[tab,folded,editing,actions])
  useEffect(()=>{
    function refresh(){resize({auto:screenSize(),w:innerWidth,h:innerHeight})}
    function escape(e:KeyboardEvent){if(e.key==='Escape'){open(false);hide(false);fold(false);showActions(null)}}
    window.addEventListener('keydown',escape)
    window.addEventListener('resize',refresh)
    screen.orientation?.addEventListener('change',refresh)
    return ()=>{
      window.removeEventListener('keydown',escape)
      window.removeEventListener('resize',refresh)
      screen.orientation?.removeEventListener('change',refresh)
    }
  },[])
  useEffect(()=>{
    function persist(){
      try{localStorage.setItem(key,JSON.stringify(state));fail(false)}catch{fail(true)}
    }
    const id=setTimeout(persist,140)
    window.addEventListener('pagehide',persist)
    document.addEventListener('visibilitychange',persist)
    return ()=>{clearTimeout(id);window.removeEventListener('pagehide',persist);document.removeEventListener('visibilitychange',persist)}
  },[state])
  useLayoutEffect(()=>{
    renderer.current??=preview(canvas.current!)
    renderer.current(design,dims,animate.current)
    animate.current=false
  },[design,dims,viewport])
  useLayoutEffect(()=>{
    if(tab===0&&!actions)row.current?.querySelector('[aria-pressed=true]')?.scrollIntoView({block:'nearest',inline:'nearest'})
  },[tab,active,actions])
  const patch=(part:Partial<Design>)=>set(prev=>editDesign(prev,part))
  const fitted=dims[0]!==viewport.auto[0]||dims[1]!==viewport.auto[1]
  const ratio=dims[0]/dims[1]
  async function save(){
    if(status==='Saving') return
    mark('Saving')
    try{
      const file=await makeFile(design,dims)
      if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[file]})){
        try{await navigator.share({files:[file]})}
        catch(e){if((e as Error).name==='AbortError'){mark('Save');return} download(file)}
      }else download(file)
      success();mark('Done')
    }catch{mark('Retry')}
  }
  useEffect(()=>{
    if(status==='Done'){
      const id=setTimeout(()=>mark('Save'),1500)
      return ()=>clearTimeout(id)
    }
  },[status])
  function restore(redo:boolean){
    if(travel(redo)){
      showActions(null)
      open(false)
      animate.current=true
    }
  }
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(!(e.ctrlKey||e.metaKey)||e.altKey||e.key.toLowerCase()!=='z'||e.target instanceof HTMLInputElement)return
      e.preventDefault()
      restore(e.shiftKey)
    }
    window.addEventListener('keydown',shortcut)
    return ()=>window.removeEventListener('keydown',shortcut)
  },[])
  function slide(y:number){
    panel.current!.style.setProperty('--drag',y+'px')
  }
  return <main className={hidden?'hidden':''} data-theme={theme==='Auto'?systemDark?'Dark':'Light':theme}>
    <button className="backdrop" aria-label={hidden?'Show controls':'Hide controls'} onClick={()=>menu?open(false):actions?showActions(null):hide(!hidden)}>
      {fitted&&<span className="bleed" style={{background:rampCSS(design)}}/>}
      <canvas ref={canvas} style={!fitted?{}:{width:Math.min(viewport.w,viewport.h*ratio),height:Math.min(viewport.h,viewport.w/ratio)}}/>
    </button>
    <header inert={hidden}>
      <button ref={attach} className="device" aria-expanded={menu} onClick={()=>{open(!menu);showActions(null)}}>
        <Icon name={ratio>1?'laptop':'mobile-phone'}/><span>{device==='Custom'?dims.join(' × '):device}</span><Icon name="chevron-down"/>
      </button>
      <div className="history">
        <button ref={attach} aria-label="Undo" disabled={!canUndo} onClick={()=>restore(false)}><Icon name="l-arrow-up-left"/></button>
        <button ref={attach} aria-label="Redo" disabled={!canRedo} onClick={()=>restore(true)}><Icon name="l-arrow-up-right"/></button>
      </div>
      <button ref={attach} className="save" onClick={()=>{open(false);void save()}} disabled={status==='Saving'}>
        {status==='Saving'?<i className="spin" aria-hidden="true"/>:status==='Done'?<Icon name="check"/>:<Icon name="download"/>}{status}
      </button>
    </header>
    {menu&&<DeviceMenu device={device} theme={theme} setTheme={theme=>set({...state,theme})} auto={viewport.auto} custom={custom} close={()=>open(false)}
      choose={(device,c)=>{set({...state,device,custom:c??custom});open(false)}}/>}
    {storageError&&<output role="alert">Storage full · Changes not saved</output>}
    <button ref={attach} className={'expand glass'+(folded?' visible':'')} inert={!folded||hidden||menu} aria-hidden={!folded||hidden||menu} aria-label="Expand" onClick={()=>fold(false)}><Icon name="filter"/></button>
    <section ref={panel} className={'panel'+(folded?' folded':'')} inert={hidden||menu||folded} aria-hidden={hidden||menu||folded}>
      <div className="surface glass" ref={surface}/>
      <button className="handle" aria-label="Collapse"
        onPointerDown={e=>{drag.current=e.clientY;e.currentTarget.setPointerCapture(e.pointerId);panel.current!.classList.add('dragging')}}
        onPointerMove={e=>{if(e.currentTarget.hasPointerCapture(e.pointerId))slide(Math.min(140,Math.max(-12,e.clientY-drag.current)))}}
        onPointerCancel={()=>{panel.current!.classList.remove('dragging');slide(0)}}
        onPointerUp={e=>{
          const dy=e.clientY-drag.current
          panel.current!.classList.remove('dragging');slide(0)
          if(Math.abs(dy)<8||dy>28){fold(true);tap()}
        }}
        onClick={e=>{if(e.detail===0)fold(true)}}><i/></button>
      <nav aria-label="Tools"><i style={{transform:'translateX('+tab*100+'%)'}}/>
        {tabs.map((name,i)=>{
          const icon=(['layout-grid','color-swatch','dots-menu'] as const)[i]
          return <button ref={attach} key={name} aria-pressed={i===tab} onClick={()=>{go(i);showActions(null);if(i!==tab)setEditing(false)}}><Icon name={icon}/>{name}</button>
        })}
      </nav>
      <div className="drawer"><div>
        <div className="content" key={tab}
          onPointerDownCapture={e=>{if(e.isPrimary&&(e.target as Element).closest('.slider,.stopTrack button'))begin()}}
          onFocusCapture={e=>{if(e.target.matches('.hex input'))begin('hex')}}
          onBlurCapture={e=>{if(e.target.matches('.hex input'))finish('hex')}}>
          {actions?<div className="actions">
            <i style={{background:rampCSS(actions.design)}}/>
            <button ref={attach} onClick={()=>{set(copy(state,actions.design));showActions(null)}}><Icon name="copy"/>Duplicate</button>
            {mine.includes(actions)&&<button ref={attach} onClick={()=>{
              const next=mine.filter(p=>p.id!==actions.id)
              set({...state,mine:next,active:active===actions.id?next[0]?.id??'Coral':active});showActions(null)
            }}><Icon name="trash"/>Delete</button>}
            <button ref={attach} aria-label="Close actions" onClick={()=>showActions(null)}><Icon name="multiply"/></button>
          </div>:tab===0?<div className="scroll presets" ref={row}
            onPointerDown={e=>{
              hold.current.opened=false
              if(e.pointerType==='mouse')scrub.current={x:e.clientX,left:e.currentTarget.scrollLeft,moved:false}
            }}
            onPointerMove={e=>{
              if(Math.hypot(e.clientX-hold.current.x,e.clientY-hold.current.y)>7)clearTimeout(hold.current.timer)
              if(e.pointerType!=='mouse'||e.buttons!==1)return
              const distance=e.clientX-scrub.current.x
              if(Math.abs(distance)>5||scrub.current.moved){
                scrub.current.moved=true
                e.currentTarget.setPointerCapture(e.pointerId)
                e.currentTarget.style.scrollSnapType='none'
                e.currentTarget.scrollLeft=scrub.current.left-distance
              }
            }}
            onLostPointerCapture={e=>{e.currentTarget.style.scrollSnapType=''}}
            onWheel={e=>{if(Math.abs(e.deltaY)>Math.abs(e.deltaX))e.currentTarget.scrollLeft+=e.deltaY}}>
            {all.map(p=><button ref={attach} key={p.id} title={p.name} aria-label={p.name}
              style={{background:rampCSS(p.design)}} aria-pressed={active===p.id}
              onPointerDown={e=>{
                clearTimeout(hold.current.timer)
                hold.current={x:e.clientX,y:e.clientY,opened:false,timer:window.setTimeout(()=>{
                  hold.current.opened=true;tap();showActions(p)
                },520)}
              }}
              onPointerCancel={()=>clearTimeout(hold.current.timer)}
              onPointerLeave={()=>clearTimeout(hold.current.timer)}
              onPointerUp={()=>clearTimeout(hold.current.timer)}
              onContextMenu={e=>{e.preventDefault();clearTimeout(hold.current.timer);showActions(p)}}
              onClick={e=>{
                if(e.detail&&hold.current.opened)return
                if(active===p.id&&mine.includes(p)){showActions(p);return}
                animate.current=true;set({...state,active:p.id})
              }}>{active===p.id&&<Icon name="check"/>}{mine.includes(p)&&<span className="customDot"/>}</button>)}
          </div>:tab===1?<Colors revision={revision} editing={editing} edit={setEditing} d={design} patch={patch}/>:<Grain d={design} patch={patch}/>}
        </div>
      </div></div>
    </section>
  </main>
}
createRoot(document.getElementById('root')!).render(<App/>)
