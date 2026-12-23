import {useEffect,useRef,useState,type SetStateAction} from 'react'
import {load,type State} from './presets'

type Snapshot=Pick<State,'active'|'mine'>
const snapshot=({active,mine}:State):Snapshot=>({active,mine})
export function useHistory(){
  const [state,render]=useState(load)
  const current=useRef(state)
  const past=useRef<Snapshot[]>([]),future=useRef<Snapshot[]>([])
  const start=useRef<Snapshot|null>(null)
  const source=useRef<'hex'|'drag'>('drag')
  const [revision,bump]=useState(0)
  function record(before:Snapshot){
    past.current.push(before)
    if(past.current.length>100)past.current.shift()
    future.current=[]
  }
  function finish(kind?:'hex'|'drag'){
    if(kind&&kind!==source.current)return
    const before=start.current
    start.current=null
    if(!before||before.mine===current.current.mine&&before.active===current.current.active)return
    if(JSON.stringify(before)!==JSON.stringify(snapshot(current.current)))record(before)
    render(current.current={...current.current})
  }
  function begin(kind:'hex'|'drag'='drag'){
    finish()
    source.current=kind
    start.current=snapshot(current.current)
  }
  useEffect(()=>{
    const up=()=>finish('drag')
    const blur=()=>finish()
    window.addEventListener('pointerup',up)
    window.addEventListener('pointercancel',up)
    window.addEventListener('blur',blur)
    return ()=>{
      window.removeEventListener('pointerup',up)
      window.removeEventListener('pointercancel',up)
      window.removeEventListener('blur',blur)
    }
  },[])
  function set(change:SetStateAction<State>){
    const prev=current.current,next=typeof change==='function'?change(prev):change
    if(!start.current&&(prev.active!==next.active||prev.mine!==next.mine))record(snapshot(prev))
    render(current.current=next)
  }
  function travel(redo:boolean){
    finish()
    const target=(redo?future:past).current.pop()
    if(!target)return false
    ;(redo?past:future).current.push(snapshot(current.current))
    render(current.current={...current.current,...target})
    bump(n=>n+1)
    return true
  }
  return {state,set,begin,finish,travel,revision,canUndo:!!past.current.length,canRedo:!!future.current.length}
}
