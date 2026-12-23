import { palette,pixels } from './render'
import type { Design,Dimensions } from './presets'

self.onmessage=({data}:{data:{design:Design,dims:Dimensions}})=>{
  const {design,dims}=data
  const image=pixels(design,dims,...dims,palette(design.stops))
  self.postMessage(image,{transfer:[image.data.buffer]})
}
