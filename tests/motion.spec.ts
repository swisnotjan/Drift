import {test, expect} from '@playwright/test'

test('tab animation frame timing',async ({page})=>{
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.waitForSelector('nav button')
  await page.waitForTimeout(500)
  const metrics=await page.evaluate(()=>new Promise(resolve=>{
    const tabs=document.querySelectorAll<HTMLButtonElement>('nav button')
    let last=0,start=0,n=0
    const frames:number[]=[]
    function tick(time:number){
      if(!start)start=time
      if(last)frames.push(time-last)
      last=time
      if(time-start>n*340&&n<9)tabs[++n%3].click()
      if(time-start<3100)requestAnimationFrame(tick)
      else resolve({fps:Math.round(1000*frames.length/(time-start)),p95:frames.sort((a,b)=>a-b)[Math.floor(frames.length*.95)],over33:frames.filter(v=>v>33.4).length})
    }
    requestAnimationFrame(tick)
  }))
  console.log('390x844',metrics)
  await expect(page.getByRole('button',{name:'Presets'})).toHaveAttribute('aria-pressed','true')
})
