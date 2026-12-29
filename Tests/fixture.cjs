'use strict';
const {pathToFileURL} = require('node:url')
const path=require('node:path')
const pw=require('playwright')
const loc = pathToFileURL(path.resolve(__dirname,'../src/UI/index.html')).href
const ids=k=>k.toString(16).padStart(64,'0')
const files=[]
function add(i,group,title,name,kind,size,page='',thread='',sub='') {
 const day='2026-02-'+String(19-group).padStart(2,'0')
 files.push({id:ids(i),project:'demo-'+group,title,name,kind,page,thread,day,path:'/Users/fixture/Documents/Codex/'+day+'/demo-'+group+'/outputs/'+sub+name,modified:Date.parse(day)/1000 + (998-i),bytes:size,ext:kind==='folder'?'':name.split('.').pop(),folder:kind==='folder'})
}
add(1,1,'海报设计','A-封面.png','image',5e5,'','aa')
add(2,1,'海报设计','B-旧稿.jpg','image',100,'','aa')
add(3,1,'海报设计','C-说明.pdf','doc',800,'','aa')
add(4,1,'海报设计','D-素材','folder',0,'','aa')
add(5,1,'海报设计','E-预览.gif','image',200,'','aa','D-素材/')
add(6,2,'走廊样稿','index.html','web',10000,'晴天画廊')
add(7,3,'独立片段','film.mp4','video',8e6)
add(8,4,'静物','城际.blend','design',4e6)
add(9,5,'短音乐','clip.wav','audio',8e4)
add(10,6,'素材压缩','package.zip','archive',12345)
add(11,7,'文档','demo.png','image',334)
add(12,8,'意外 <em id="unsafe">颜色</em>','x"><span id=bad>.jpg','image',11)
add(13,9,'失败的预览','preview.jpeg','image',20)
add(14,10,'长标题'.repeat(44),'long-name-'.repeat(13)+'.txt','doc',30)
add(15,11,'代码','tool.js','code',2021)
add(16,12,'SVG 示例','alt.svg','image',456)
add(17,13,'外观','raw.psd','design',22334)
const preview=color=>'data:image/svg+xml;base64,'+Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="100" viewBox="0 0 160 100"><rect width="160" height="100" fill="'+color+'"/><circle cx="70" cy="50" r="26" fill="white"/></svg>').toString('base64')
const first=preview('#255853'),second=preview('#805169')
async function newBrowser(browserName){
 const options = {headless:true}
 if (browserName === 'chromium') options.channel = 'chromium'
 return await pw[browserName].launch(options)
}
async function fakePage(browser,settings={}) {
 const seen=[]
 const state={...{files,prefs:'{}',fail:false,ocr:'蓝风信子',throwOp:'',delay:0,source:false,location:'/Users/fixture/Documents/Codex',isDefault:true},...settings}
 const profiles=new Map()
 let active=state.location
 const page=await browser.newPage({viewport:{width:1260,height:838},locale:'zh-CN',timezoneId:state.timezoneId,reducedMotion:'reduce'})
 page.setDefaultTimeout(3500)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text())})
 await page.route(/^(https?|wss?):/i,route=>{errors.push('Unexpected network request');return route.abort()})
 await page.exposeFunction('__bridge',async req=>{
   const {op,id}=req
   seen.push(req)
   if (op===state.throwOp)throw Error('模拟 '+op+' 失败')
   switch(op) {
    case 'load':return {prefs:state.prefs,profile:active,path:active,isDefault:state.isDefault,limit:state.limit,platform:state.platform,version:state.version}
    case 'save':
      if(req.profile!==active)throw Error('保存到了错误的资料库')
      if(state.saveDelay)await new Promise(r=>setTimeout(r,state.saveDelay))
      state.prefs=req.data
      return true
    case 'importPlan':return state.importPlan||false
    case 'scan': if(state.scan)return state.scan(req);if(state.fail)throw Error('测试文件夹无权读取');return {path:state.location,isDefault:state.isDefault,items:JSON.stringify(state.files)}
    case 'thumb':
      if(state.images)return state.images[id]||""
      if(state.delay) await new Promise(r=>setTimeout(r,state.delay))
      if(id===ids(13))throw Error('静态封面不可用')
      if(id===ids(11))return ''
      return parseInt(id,16)%2===1?first:second
    case 'excerpt':return {text:state.text?.[id]||'',cut:false}
    case 'read':
      if(state.read)return state.read(req)
      if(state.readDelay)await new Promise(r=>setTimeout(r,state.readDelay))
      return id===ids(2)?state.ocr:state.text?.[id]||''
    case 'open':return 'opened'
    case 'source':
      if(!state.source)return false
      profiles.set(active,state.prefs)
      active=state.location
      state.prefs=profiles.get(active)||'{}'
      return {prefs:state.prefs,profile:active,path:active,isDefault:state.isDefault,limit:state.limit,platform:state.platform,version:state.version}
    default:return true
   }
 })
 if(state.platform)await page.addInitScript(()=>{window.__TAURI__={core:{invoke:(method,{req})=>window.__bridge(req)}}})
 else await page.addInitScript(()=>{ Object.defineProperty(window,'webkit',{value:{messageHandlers:{local:{postMessage:req=>window.__bridge(req)}}},configurable:true})})
 await page.goto(loc)
 await page.waitForSelector('#tools #sort')
 return {page,state,seen,errors}
}
module.exports={loc,ids,files,newBrowser,fakePage}
