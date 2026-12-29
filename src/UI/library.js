'use strict'

// One scan at a time. Coalesce requests and discard a result if the library
// or scope changed while the native side was still reading it.
let unreadable=0, unreadableExamples=[]
let scanning=null, nextScan=null, refreshDeferred=false

function drawLibraryStatus(){
  const warning=$('#libraryWarning')
  warning.hidden=!!error||!unreadable
  if(warning.hidden)warning.replaceChildren()
  else{
    const paths=unreadableExamples.join(' · ')
    warning.innerHTML=`<div>有 ${unreadable} 个目录未能读取，已保留相关引用。${paths?`<small title="${esc(paths)}">${esc(paths)}</small>`:''}</div>
      ${btn('refresh','refresh','重试','plain small')}`
  }
  const status=$('#starStatus')
  const active=current==='heart'&&!project&&!error
  const missing=active?prefs.stars.filter(id=>!get(id)).length:0
  const replaced=active?prefs.stars.filter(id=>conflicts.has(id)).length:0
  status.hidden=!(missing||replaced)
  if(status.hidden)status.replaceChildren()
  else{
    const detail=[(prefs.stars.length-missing-replaced)+' 份可用',
      missing?missing+(unreadable?' 份暂未读到':' 份范围外或待找回'):'',
      replaced?replaced+' 份同名待核对':''].filter(Boolean)
    status.innerHTML=`<div>${detail.join(' · ')}</div>${btn('missingStars',null,'核对收藏','plain link small')}`
  }
}
function pauseRefresh(){
  return switching||el.peek.open||el.repair.open||el.compare.open||document.activeElement.matches('textarea')||
    $('#nameEntry:not([hidden])')||transfer||transferBusy
}
function resumeRefresh(){
  if(refreshDeferred&&!pauseRefresh())refreshLibrary(true)
}
document.addEventListener('focusout',()=>{
  if(refreshDeferred)setTimeout(resumeRefresh,0)
})
function refreshLibrary(quiet=false){
  if((quiet&&pauseRefresh())||transfer||transferBusy){
    refreshDeferred=true
    return Promise.resolve()
  }
  refreshDeferred=false
  if(scanning){
    nextScan=nextScan===false?false:quiet
    return scanning
  }
  scanning=(async()=>{
    try{
      do{
        nextScan=null
        await scanLibrary(quiet)
        quiet=nextScan
      }while(quiet!==null)
    }finally{
      scanning=null
      loading=false
      $('header [data-act=refresh]').classList.remove('busy')
    }
  })()
  return scanning
}
function mergeChanges(data){
  const byID=new Map(lookup)
  for(const id of data.removed)byID.delete(id)
  for(const item of data.updated)byID.set(item.id,item)
  return [...byID.values()].sort((a,b)=>b.modified-a.modified||(a.path<b.path?-1:a.path>b.path?1:0))
}
function scrollAnchor(){
  const index=gridWindow.topIndex()
  const visible=displays[index]
  if(!visible||index<=0)return null
  return {id:visible.a.id,root:visible.grouped?visible.a.root:null,
    offset:el.scroll.scrollTop-gridWindow.start-Math.floor(index/gridWindow.cols)*gridWindow.pitch}
}
function restoreAnchor(anchor){
  if(!anchor)return
  const index=displays.findIndex(x=>anchor.root?x.a.root===anchor.root:x.a.id===anchor.id)
  if(index<0)return
  gridWindow.jump(index)
  el.scroll.scrollTop+=anchor.offset
}
async function scanLibrary(quiet){
  const turn=++epoch, profile=profileID, scope=prefs.scope
  const outdated=()=>turn!==epoch||profile!==profileID||scope!==prefs.scope
  loading=true
  $('header [data-act=refresh]').classList.add('busy')
  if(!all.length&&!quiet)render()
  try{
    let data=await api('scan',{revision:error?'':scanSignature,scope,delta:!!desktop,full:!quiet||!!error})
    if(outdated())return
    if(data.base!==undefined&&data.base!==scanSignature){
      data=await api('scan',{scope,revision:'',full:true})
      if(outdated())return
    }
    if(quiet&&pauseRefresh()&&!data.unchanged){
      refreshDeferred=true
      return
    }
    loading=false
    if(data.unchanged){
      if(!quiet&&hasReadFailures())indexContent().catch(report)
      if(!quiet)toast(unreadable?'仍有 '+unreadable+' 个目录未能读取':'资料库已是最新，共 '+all.length+' 项')
      return
    }
    const firstScan=!scanSignature
    const signature=data.revision||data.items
    const changed=error||scanSignature!==signature||source!==data.path||unreadable!==(data.unreadable||0)
    standard=data.isDefault
    source=data.path
    error=''
    unreadable=data.unreadable||0
    unreadableExamples=data.examples||[]
    let linked=0
    if(changed){
      const files=data.base!==undefined?mergeChanges(data):JSON.parse(data.items)
      const anchor=!firstScan&&scrollAnchor()
      if(el.peek.open)exitDialog(el.peek)
      if(el.repair.open)exitDialog(el.repair)
      if(el.compare.open)exitDialog(el.compare)
      const previous=lookup
      setFiles(files)
      linked=reconcileReferences(previous)
      scanSignature=signature
      if(project&&!groups.has(project.root)){project=null;resetSelection()}
      indexContent(previous).catch(report)
      if(el.detail.open&&!get(detailID)){exitDialog(el.detail);detailID=''}
      if(!all.some(a=>outputFolder.test(pathParts(a.path)))&&!standard)prefs.group=false
      render(firstScan)
      restoreAnchor(anchor)
      if(el.detail.open)refreshDetail(previous)
      if(el.panel.open&&['tray','plans'].includes(panelKind))refreshPanel()
      if(el.panel.open&&panelKind==='missingStars'){
        if(prefs.stars.some(id=>!available(id)))showPanel(panelKind)
        else closeTop()
      }
    }else if(!quiet&&hasReadFailures())indexContent().catch(report)
    if(unreadable)return
    if(linked&&!firstScan)toast('已为 '+linked+' 份文件更新引用')
    else if(!quiet)toast('资料库已更新，共 '+all.length+' 项')
  }catch(e){
    if(outdated())return
    error=e.message||String(e)
    loading=false
    render()
  }
}
window.refreshLibrary=refreshLibrary
