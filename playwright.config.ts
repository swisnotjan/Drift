import {defineConfig} from '@playwright/test'
export default defineConfig({
  testDir:'tests',
  use:{baseURL:'http://127.0.0.1:4181',channel:process.platform==='win32'?'msedge':undefined,
    launchOptions:{args:['--enable-unsafe-swiftshader']}},
  webServer:{command:'npm run preview -- --host 127.0.0.1 --port 4181',url:'http://127.0.0.1:4181',reuseExistingServer:true}
})
