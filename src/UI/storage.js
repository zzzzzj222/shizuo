'use strict'

function freshState(){
  return {stars:[],recents:[],tray:[],plans:[],references:{},versions:{},changes:{},note:{},
    layout:'grid',group:true,sort:'new',draft:'',ocr:false,documents:false,covers:{},scope:'both',
    previousOrder:null,planTitle:''}
}

let profileID='', limitBytes=32*1024*1024, writeTimer, writeJob, edited=0, stored=0
let saveFailure='', previousTray=null, switching=false
const pendingTexts=new Map()
const sessionUndo=new Map()

function useProfile(data){
  stopLocalOcr()
  readMode='active'
  releaseReaders()
  configureDesktop(data)
  const incoming=JSON.parse(data.prefs||'{}')
  if(!incoming||Array.isArray(incoming)||typeof incoming!=='object')throw Error('无法读取本地记录')
  profileID=data.profile||data.path
  source=data.path
  unreadable=0
  unreadableExamples=[]
  standard=data.isDefault
  limitBytes=data.limit||32*1024*1024
  prefs=Object.assign(freshState(),incoming)
  if(!['both','top','outputs'].includes(prefs.scope))prefs.scope='both'
  trayUndo=sessionUndo.get(profileID)?.trayUndo||null
  deletedPlan=sessionUndo.get(profileID)?.deletedPlan||null
  edited=stored=0
  pendingTexts.clear()
  saveFailure=''
  resumeVisible=!!(prefs.tray.length||prefs.draft||prefs.recents.length)
  resumeDismissed=false
  sessionLast=prefs.recents[0]||''
  conflicts.clear()
  indexPrefs()
}

// Move a persistent warning to the foreground dialog. A transient toast can
// otherwise disappear while a failed draft is still visible in the editor.
function showSaveState(){
  const warning=$('#saveState')
  if(!warning)return
  warning.hidden=!saveFailure
  if(!saveFailure){warning.replaceChildren();return}
  const parent=[el.peek,el.compare,el.repair,el.panel,el.detail].find(d=>d?.open)
  if(parent&&warning.parentNode!==parent)parent.querySelector('.dialogTop').after(warning)
  else if(!parent&&warning.parentNode!==el.tools.parentNode)$('#tools').after(warning)
  const html=`<span><strong>未保存</strong>　${esc(saveFailure)}</span>
    ${pendingTexts.size?btn('rescueText','copy','复制文字','plain small'):''}
    ${btn('retrySave','refresh','重试','secondary small')}`
  if(warning.innerHTML!==html)warning.innerHTML=html
}
async function rescueText(){
  const entries=Array.from(pendingTexts.values())
  const text=entries.length===1?entries[0].text:entries.map(v=>v.name+'\n'+v.text).join('\n\n')
  if(!text){toast('没有需要复制的文字');return}
  await api('copyDraft',{text})
  toast('已复制未保存的文字')
}
// Count UTF-8 payloads only on request or when a save would overflow.
function largestRecords(){
  const encoder=new TextEncoder()
  const weights=[
    ['方案',prefs.plans],['备注',prefs.note],['续作台',prefs.tray,prefs.draft,prefs.previousOrder],
    ['引用信息',prefs.references,prefs.versions,prefs.changes],['收藏与浏览',prefs.stars,prefs.covers,prefs.recents]
  ].map(([label,...items])=>[label,items.reduce((sum,item)=>sum+encoder.encode(JSON.stringify(item)).length,0)])
  const [label,bytes]=weights.sort((a,b)=>b[1]-a[1])[0]
  return bytes>50?label+'占用最多，约 '+formatBytes(bytes)+'。':''
}
async function drainWrites(){
  while(stored!==edited){
    const revision=edited
    rememberReferences()
    const data=JSON.stringify(prefs)
    if(data.length>=limitBytes/3&&new TextEncoder().encode(data).length>=limitBytes){
      throw Error('记录已满。'+largestRecords()+'请先复制文字，再整理本库记录。')
    }
    await api('save',{data,profile:profileID})
    stored=revision
  }
  pendingTexts.clear()
  if(saveFailure){saveFailure='';showSaveState()}
}
function flushWrites(){
  clearTimeout(writeTimer)
  if(!writeJob&&stored!==edited){
    writeJob=drainWrites().catch(e=>{
      saveFailure=e.message||String(e)
      showSaveState()
      throw e
    }).finally(()=>{writeJob=null})
  }
  return writeJob||Promise.resolve()
}
function persist(){
  edited++
  return flushWrites()
}
function save(){persist().catch(report)}
function scheduleWrite(delay){
  edited++
  clearTimeout(writeTimer)
  writeTimer=setTimeout(()=>flushWrites().catch(report),delay)
}
function writeText(id,text,name){
  scheduleWrite(260)
  pendingTexts.set(id,{name,text})
  if(saveFailure&&!$('#saveState [data-act=rescueText]'))showSaveState()
}
window.finishWriting=async()=>{
  try{if(transferTask)await transferTask;await flushWrites();return true}catch{return false}
}
document.addEventListener('focusout',e=>{
  if(e.target.matches('#note,#draft'))flushWrites().catch(report)
})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)window.finishWriting()
})

async function switchLibrary(reset){
  if(switching)return
  switching=true
  try{
    if(scanning)await scanning
    await flushWrites()
    const next=await api('source',{reset})
    if(!next)return
    if(next.path===source){closeTop();await refreshLibrary();return}
    sessionUndo.set(profileID,{trayUndo,deletedPlan})
    previousTray=prefs.tray.length||prefs.draft?{
      ids:[...prefs.tray],draft:prefs.draft,order:prefs.previousOrder?.slice()||null,
      names:new Map([...prefs.tray,...(prefs.previousOrder||[])].map(id=>[id,referenceName(id)])),
      name:pathParts(source).split('/').filter(Boolean).pop()||'上个资料库'
    }:null
    while(el.detail.open||el.panel.open||el.repair.open)closeTop()
    useProfile(next)
    clearPreviews()
    scanSignature=''
    error=''
    setFiles([])
    foundText.clear()
    clearSupplement()
    searchRun++
    navigate('all')
    await refreshLibrary()
    toast('已切换资料库 · 正文搜索'+(prefs.documents?'开启':'关闭')+' · 图片文字'+(prefs.ocr?'开启':'关闭'))
  }finally{switching=false;resumeRefresh()}
}
