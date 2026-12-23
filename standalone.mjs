import {readFileSync,writeFileSync} from 'node:fs'
const html=readFileSync('dist/index.html','utf8')
const standalone=html
  .replace(/<script [^>]*src="([^"]+)"><\/script>/,(_,path)=>
    '<script type="module">'+readFileSync('dist'+path,'utf8').replaceAll('</script','<\\/script')+'</script>')
  .replace(/<link rel="stylesheet" [^>]*href="([^"]+)">/,(_,path)=>
    '<style>'+readFileSync('dist'+path,'utf8')+'</style>')
writeFileSync('Drift.html',standalone)
