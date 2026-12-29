'use strict'
// Serve local assets under a CSP matching the app and deny every external request.
const {newBrowser}=require('./fixture.cjs')
const http=require('node:http'),path=require('node:path'),os=require('node:os'),fs=require('node:fs')
const assert=require('node:assert/strict')
const prepare=require('../scripts/prepare.cjs')
const config=require('../src-tauri/tauri.conf.json')
;(async()=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'shizuo-ocr-'))
 const browser=await newBrowser('chromium')
 const calls=[]
 const server=http.createServer((req,res)=>{
   calls.push(req.url)
   let filename=new URL(req.url,'http://localhost').pathname
   if(filename==='/')filename='/index.html'
   if(!/^\/(ocr\/)?[\w.-]+$/.test(filename)||filename.includes('..')){res.writeHead(404).end();return}
   const local=path.join(folder,filename)
   if(!fs.existsSync(local)){res.writeHead(404).end();return}
   const mime={'.svg':'image/svg+xml','.js':'application/javascript','.html':'text/html','.css':'text/css'}
   res.setHeader('Content-Type',mime[path.extname(filename)]||'application/octet-stream')
   res.setHeader('Content-Security-Policy',config.app.security.csp)
   res.end(fs.readFileSync(local))
 })
 try{
   prepare(folder,'windows')
   await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
   const url='http://127.0.0.1:'+server.address().port
   const p=await browser.newPage()
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   p.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
   await p.context().route('**/*',route=>{
     if(new URL(route.request().url()).origin===url)return route.continue()
     errors.push('Non-local request');return route.abort()
   })
   await p.addInitScript(()=>{window.__TAURI__={core:{invoke:async(_,{req})=>req.op==='load'?
     {platform:'windows',path:'C:\\Demo',prefs:'{}'}:{items:'[]',path:'C:\\Demo'}}}})
   await p.goto(url)
   assert(!calls.some(c=>c.startsWith('/ocr/')))
   const answer=await p.evaluate(async testChinese=>{
     const c=document.createElement('canvas')
     c.width=1000;c.height=210
     const g=c.getContext('2d')
     g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
     g.fillStyle='black';g.font='bold 98px Arial';g.fillText('SHIZUO 2026',55,137)
     const english=await recognizeLocal(c.toDataURL('image/png'))
     let chinese
     if(testChinese){
       c.width=960;c.height=180
       g.fillStyle='white';g.fillRect(0,0,c.width,c.height)
       g.fillStyle='black';g.font='bold 56px "PingFang SC", sans-serif';g.fillText('海上航线 2026',45,104)
       const pixels=c.toDataURL('image/png')
       window.__TAURI__.core.invoke=async()=>({status:'localOcr',image:pixels})
       prefs.ocr=true
       chinese=await readForSearch({id:'fixture',kind:'image'})
     }
     stopLocalOcr()
     return {english,chinese}
   },process.platform==='darwin')
   const requests=calls.filter(a=>a.startsWith('/ocr/'))
   console.log('Local OCR',answer,requests,errors)
   assert.deepEqual(errors,[])
   assert.match(answer.english.text,/2026/)
   if(process.platform==='darwin')assert.match(answer.chinese.text,/海上航线/)
   for(const lang of ['eng','chi_sim'])assert(requests.includes('/ocr/'+lang+'.traineddata'))
   console.log('PASS Windows offline OCR and no external requests')
 }finally{await browser.close();server.close();fs.rmSync(folder,{recursive:true,force:true})}
})().catch(e=>{console.error(e);process.exitCode=1})
