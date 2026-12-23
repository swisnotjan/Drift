import {test,expect} from '@playwright/test'
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'

test('offline file with touch and rotated viewport',async({browser})=>{
  const page=await browser.newPage({hasTouch:true,isMobile:true,viewport:{width:360,height:740},deviceScaleFactor:2})
  await page.addInitScript(()=>Object.defineProperty(navigator,'canShare',{value:()=>false}))
  await page.goto(pathToFileURL('Drift.html').href)
  await page.getByRole('button',{name:'Honey'}).tap()
  await page.getByRole('button',{name:'Grain'}).tap()
  await page.locator('.slider').first().tap({position:{x:180,y:35}})
  await page.setViewportSize({width:740,height:360})
  await expect(page.getByRole('slider',{name:'Amount'})).not.toHaveAttribute('aria-valuenow','13')
  const pending=page.waitForEvent('download')
  await page.locator('.save').tap()
  expect((await pending).suggestedFilename()).toMatch(/\.png$/)
  await page.close()
})

test('mobile editor',async({page})=>{
  page.on('pageerror',e=>{throw e})
  page.on('console',m=>{if(m.type()==='warning'||m.type()==='error')console.log(m.text())})
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  await expect(page.getByRole('button',{name:'Coral'})).toBeVisible()
  await page.waitForTimeout(500)
  await page.screenshot({path:'test-results/mobile.png'})
  await click('Glacier')
  await click('Grain')
  await page.getByRole('slider',{name:'Amount'}).press('Home')
  await page.waitForTimeout(400)
  await page.screenshot({path:'test-results/grain.png'})
  await click('Colors')
  await click('Add color')
  await page.getByLabel('Hex').fill('#FF5500')
  await page.waitForTimeout(350)
  await page.screenshot({path:'test-results/colors.png'})
  await click('Done')
  await click('Reverse colors')
  await click('Collapse')
  await click('Expand')
  await click('Hide controls')
  await click('Show controls')
  await click('Auto')
  await page.getByLabel('Width').fill('720')
  await page.getByLabel('Height').fill('1600')
  await click('Apply custom size')
  await page.waitForTimeout(300)
  await page.reload()
  await expect(page.locator('.device')).toHaveText('720 × 1600')
  await click('Grain')
  await expect(page.getByRole('slider',{name:'Amount'})).toHaveAttribute('aria-valuenow','0')
})

test('4K download and fallback',async({page})=>{
  await page.addInitScript(()=>{
    const get=HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:get.call(this,type,...args)}
  })
  await page.goto('/')
  await page.locator('.device').click()
  await page.getByRole('button',{name:/^4K/}).click()
  const pending=page.waitForEvent('download')
  await page.locator('.save').click()
  const file=readFileSync(await (await pending).path())
  expect(file.readUInt32BE(16)).toBe(3840)
  expect(file.readUInt32BE(20)).toBe(2160)
  await page.screenshot({path:'test-results/wide.png'})
})

test('GPU preview matches downloaded pixels and references',async({page})=>{
  await page.setViewportSize({width:590,height:1280})
  await page.goto('/')
  for(const [name,expected] of [
    ['Coral',[244,134,111]],['Plum',[145,132,142]],['Glacier',[121,149,161]]
  ] as const){
    await page.getByRole('button',{name}).click()
    await page.waitForTimeout(420)
    await page.locator('.backdrop').click()
    await page.waitForTimeout(350)
    const preview=await page.screenshot()
    await page.locator('.backdrop').click()
    const pending=page.waitForEvent('download')
    await page.locator('.save').click()
    const png=readFileSync(await (await pending).path())
    const stats=await page.evaluate(async urls=>{
      const [a,b]=await Promise.all(urls.map(async data=>{
        const img=new Image()
        img.src='data:image/png;base64,'+data
        await img.decode()
        const c=document.createElement('canvas')
        c.width=img.width;c.height=img.height
        const ctx=c.getContext('2d')!
        ctx.drawImage(img,0,0)
        return ctx.getImageData(0,0,c.width,c.height).data
      }))
      const avg=[0,0,0]
      for(let x=0;x<590;x++) for(let c=0;c<3;c++)avg[c]+=b[(590*640+x)*4+c]/590
      return {avg,delta:a.reduce((sum,n,i)=>sum+Math.abs(n-b[i]),0)/a.length}
    },[preview.toString('base64'),png.toString('base64')])
    console.log(name,stats)
    expect(stats.delta).toBeLessThan(1)
    expected.forEach((v,i)=>expect(Math.abs(v-stats.avg[i])).toBeLessThan(2))
  }
})

