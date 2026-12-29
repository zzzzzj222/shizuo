'use strict'

// The desktop shell and the older Mac build share one UI and one request
// vocabulary. No caller supplies paths to the native file commands.
const desktop=window.__TAURI__?.core
let onWindows=false, appVersion=desktop?'2.2.0':'1.2'
function configureDesktop(data){
  onWindows=data.platform==='windows'
  appVersion=data.version||appVersion
  document.documentElement.classList.toggle('windows',onWindows)
  document.querySelector('header kbd').textContent=shortcut('F')
  document.querySelector('[data-act=refresh]').title='刷新资料库 ('+shortcut('R')+')'
}
const shortcut=key=>(onWindows?'Ctrl + ':'⌘ ')+key
const pathParts=path=>onWindows?path.replaceAll('\\','/'):path
const displayPath=path=>onWindows?path.replace(/^[A-Za-z]:\\Users\\[^\\]+/i,'~'):path.replace(/^\/Users\/[^/]+/,'~')
const referencePath=path=>onWindows?'"'+path+'"':JSON.stringify(path)
const outputFolder=/^(.*\/\d{4}-\d{2}-\d{2}\/[^/]+)\/outputs\//
function projectPath(path){
  const normal=pathParts(path)
  return outputFolder.exec(normal)?.[1]||normal.slice(0,normal.lastIndexOf('/'))
}

async function api(op,extra={}){
  const req={op,...extra}
  if(!desktop)return window.webkit.messageHandlers.local.postMessage(req)
  if(onWindows&&op==='quick')return peekFile(extra.id)
  const generation=ocrGeneration
  const result=await desktop.invoke('local',{req})
  if(op==='read'&&result?.status==='localOcr'){
    if(!prefs.ocr||generation!==ocrGeneration)return {text:'',status:'empty'}
    return recognizeLocal(result.image)
  }
  return result
}
if(desktop){
  window.shizuoClose=async()=>{
    let ok=false
    try{ok=await window.finishWriting?.()??true}finally{
      await api('finish',{data:ok?'saved':'failed'})
    }
  }
  // The native monitor notifies once per pending batch, regardless of burst size.
  let last=Date.now(), wakeTimer, dirty=false
  window.libraryChanged=()=>{
    dirty=true
    if(!wakeTimer)wakeTimer=setTimeout(()=>{
      wakeTimer=0
      check()
    },64)
  }
  const check=()=>{
    if(!document.hidden&&document.hasFocus()&&(dirty||Date.now()-last>4000)&&window.refreshLibrary){
      dirty=false
      last=Date.now()
      window.refreshLibrary(true)
    }
  }
  setInterval(check,35000)
  window.addEventListener('focus',check)
  document.addEventListener('visibilitychange',check)
}

// The offline fallback is a separately packaged worker. Never hand it the
// original file path. Release its memory on opt-out or library change.
let clientLoading,readerJob,ocrGeneration=0
function loadOcrClient(){
  if(!clientLoading)clientLoading=new Promise((resolve,reject)=>{
    const tag=document.createElement('script')
    tag.src='ocr/client.js'
    tag.onload=resolve
    tag.onerror=()=>{clientLoading=null;reject(Error('无法读取本地识别资源'))}
    document.head.append(tag)
  })
  return clientLoading
}
function stopLocalOcr(){
  ocrGeneration++
  const old=readerJob
  readerJob=null
  if(old)old.then(worker=>worker.terminate()).catch(()=>{})
}
async function recognizeLocal(image){
  if(!onWindows||!image?.startsWith('data:image/'))return {text:'',status:'unsupported'}
  const pass=ocrGeneration
  let timer
  try{
    const operation=async()=>{
      await loadOcrClient()
      if(pass!==ocrGeneration)throw Error('已停止识别')
      const url=file=>new URL('ocr/'+file,location.href).href
      if(!readerJob)readerJob=window.Tesseract.createWorker(['chi_sim','eng'],1,{
        workerPath:url('worker.js'),corePath:url('core.js'),langPath:url('').replace(/\/$/,''),
        workerBlobURL:false,cacheMethod:'none',gzip:false,errorHandler:()=>{}
      })
      const worker=await readerJob
      if(pass!==ocrGeneration)throw Error('已停止识别')
      const {data}=await worker.recognize(image)
      const full=data.text.trim()
      return {text:full.slice(0,32768),status:full.length>32768?'cut':full?'ok':'empty'}
    }
    return await Promise.race([operation(),new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('识别超时')),45000)
    })])
  }catch{
    if(pass===ocrGeneration)stopLocalOcr()
    return {text:'',status:'failed'}
  }finally{clearTimeout(timer)}
}

// Space opens a non-executing viewer on Windows. External applications are
// launched only by the explicit Open command in a file's details.
async function peekFile(id){
  const a=available(id)
  if(!a)return
  if(el.peek.open){closeTop();return}
  replaceBody(el.peek,`<div class="dialogTop"><h2>${esc(a.name)}</h2>${btn('finder','folder','在资源管理器中显示','plain link small',dataID(id))}${mini('close','x','关闭 (Esc)')}</div>
    <div class="peekBody" tabindex="0">正在读取预览…</div>`)
  const body=el.peek.querySelector('.peekBody')
  body.focus()
  try{
    if(visual(a)||['psd','pdf'].includes(a.ext)){
      const src=await thumbnail(a,true)
      if(src){const img=new Image();img.alt=a.name;img.src=src;body.replaceChildren(img);return}
    }else if(['doc','code'].includes(a.kind)){
      const result=await api('excerpt',{id})
      if(result?.text){
        const pre=document.createElement('pre')
        pre.textContent=result.text+(result.cut?'\n\n只显示开头部分。':'')
        body.replaceChildren(pre)
        return
      }
    }
    body.textContent='此文件没有可用的静态预览。可在资源管理器中查看原件。'
  }catch{body.textContent='预览暂时不可用，请刷新资料库后重试。'}
}
