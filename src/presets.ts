export type Stop = { id:string, hex:string, at:number, curve?:number[] }
export type Design = {
  stops: Stop[], angle: number, amount: number, size: number, softness: number
}
export type Dimensions = [number, number]
export type Preset={id:string,name:string,design:Design}
export type Theme='Auto'|'Light'|'Dark'
export type State={active:string, mine:Preset[], device:string, custom:Dimensions, theme:Theme}

function factory(name:string,colors:string,positions=[0,32,63,100],curves:number[][]=[]):Preset{
  const stops=colors.split(' ').map((hex,i)=>({id:name+'-'+i,hex:'#'+hex,at:positions[i],curve:curves[i]}))
  return {id:name,name,design:{stops,angle:0,amount:13,size:1.3,softness:32}}
}
export const presets=[
  factory('Coral','3D0405 AA3325 F4866F F0D7D3',[0,20,50,100],[[.53],[.39,.72],[.22,.45,.67,.86]]),
  factory('Plum','180614 B3A8B0 D5CAD2 E8DFE4',[0,60,70,100],[[0,.06,.33,.57,.8],[],[1,1]]),
  factory('Glacier','0D1018 1D2236 608292 F0F1EE',[0,10,40,100],[[],[.32,.69],[.18,.34,.5,.67,.84]]),
  factory('Honey','47200D B55013 FFA341 FFEAD5',[0,25,55,100]),
  factory('Iris','1E1239 553590 977BDF F6E6F2',[0,25,50,100]),
  factory('Lagoon','052421 115856 4F9F8C F5F2D9',[0,25,50,100]),
  factory('Peony','420925 A02A54 EB6382 FFE0BD',[0,25,50,100]),
  factory('Cobalt','040A34 0F33A2 3964EB E2EEFF',[0,25,50,100]),
  factory('Sage','182217 465638 92A77B FBF4DE',[0,25,50,100]),
  factory('Smoke','080808 181818 454545 DADADA',[0,25,50,100])
]
export const key='drift.v2'
export const initial:State={active:'Coral',mine:[],theme:'Auto',device:'Auto',custom:[1440,3200]}
export function copy(state:State,design:Design):State{
  const id='user-'+crypto.randomUUID()
  const name='Custom '+(1+state.mine.reduce((n,p)=>Math.max(n,Number(p.name.split(' ')[1])||0),0))
  return {...state,active:id,mine:[{id,name,design},...state.mine]}
}
export function editDesign(state:State,part:Partial<Design>):State{
  const current=selected(state).design
  const design={...current,...part}
  if(Object.keys(part).every(k=>current[k as keyof Design]===design[k as keyof Design]))return state
  if(!state.mine.some(p=>p.id===state.active))return copy(state,design)
  return {...state,mine:state.mine.map(p=>p.id===state.active?{...p,design}:p)}
}
export function selected(state:State){
  return state.mine.find(p=>p.id===state.active)??presets.find(p=>p.id===state.active)??presets[0]
}
function restore(design:Design){
  return {...design,stops:design.stops.map((s,i)=>({...s,id:s.id??'legacy-'+i}))}
}
export function load():State{
  try {
    const saved=JSON.parse(localStorage.getItem(key)??'null')
    if(saved&&Array.isArray(saved.mine))return {...saved,mine:saved.mine.map((p:Preset)=>({...p,design:restore(p.design)}))}
    const old=JSON.parse(localStorage.getItem('drift.v1')??'null')
    if(old?.design?.stops?.length){
      // v1 used numeric indices. Only the first nine entries kept their order.
      const builtIn=old.preset===16?presets.find(p=>p.id==='Smoke'):old.preset<9?presets[old.preset]:undefined
      const base={...initial,device:old.device,custom:old.custom}
      const {amount,size,softness,angle}=old.design
      if(!builtIn||angle||amount!==13||size!==1.3||softness!==32)return copy(base,restore(old.design))
      return {...base,active:builtIn.id}
    }
  }catch{}
  return initial
}

export const devices: Record<string,Dimensions> = {
  'iPhone 13 / 14':[1170,2532], 'iPhone 15 / 16':[1179,2556],
  'iPhone 16 Pro':[1206,2622], 'iPhone 16 Pro Max':[1320,2868],
  'Pixel 9':[1080,2424], 'Galaxy S24 Ultra':[1440,3120],
  'iPad Air 11″':[1640,2360], 'iPad Pro 13″':[2064,2752],
  'MacBook Air 13″':[2560,1664], 'MacBook Pro 14″':[3024,1964],
  'Full HD':[1920,1080], 'QHD':[2560,1440], '4K':[3840,2160]
}
