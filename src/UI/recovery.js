'use strict'

let resumeVisible=false, resumeDismissed=false, sessionLast='', detailNew=[]
function changeSummary(ids){
  const counts={missing:0,conflict:0,updated:0,moved:0}
  for(const id of ids){
    if(conflicts.has(id))counts.conflict++
    else if(!get(id))counts.missing++
    else if(prefs.changes[id])counts[prefs.changes[id].type]++
  }
  return [[counts.conflict,'待核对'],[counts.missing,'待找回'],[counts.updated,'已更新'],[counts.moved,'已移动']]
    .filter(([n])=>n).map(([n,label])=>n+' 份'+label).join(' · ')
}
function newerPair(ids){
  const tested=new Set()
  for(const id of ids){
    const a=available(id), stamp=prefs.versions[id]?.latest
    if(!a||!stamp||tested.has(a.root)||!(visual(a)||a.ext==='pdf'))continue
    tested.add(a.root)
    const other=groups.get(a.root).find(b=>b.id!==id&&b.modified>stamp&&available(b.id)&&comparable([a,b]))
    if(other)return [a,other]
  }
  return null
}
function resumeIDs(){
  if(prefs.tray.length||prefs.draft)return prefs.tray
  return sessionLast&&get(sessionLast)?[sessionLast]:[]
}
function drawRecovery(){
  const node=$('#resume')
  const ids=resumeIDs()
  const visible=!resumeDismissed&&current==='all'&&!el.q.value&&!project&&!choosing&&!error&&all.length+prefs.tray.length>0
  const summary=visible?changeSummary(ids):''
  const pair=visible&&ids.length?newerPair(ids):null
  const active=visible&&(resumeVisible||summary||pair)&&(ids.length||prefs.draft)
  node.hidden=!active
  if(!active){node.replaceChildren();return}
  const first=ids.map(available).find(Boolean)
  const title=prefs.planTitle||(first?firstTitle(first):ids.length?referenceName(ids[0]):'未完成的修改要求')
  const info=[prefs.tray.length?prefs.tray.length+' 份参考文件':'',summary,pair?'同组有新稿':''].filter(Boolean).join(' · ')
  const problem=ids.find(id=>!available(id))
  node.innerHTML=`<div class="resumeText">${icon('recent',19)}<div>
    <strong title="${esc(title)}">${esc(title)}</strong>
    <span>${esc(info||'上次查看')}</span></div></div>
    ${problem?btn('repair',null,conflicts.has(problem)?'核对原件':'找回原稿','plain link small',dataID(problem)):
      pair?btn('compareNew','compare','对比新稿','plain link small'):''}
    ${btn('resume','arrow','继续上次工作','primary small')}
    ${mini('hideResume','x','收起上次工作')}`
}
function acknowledgeChanges(ids){
  for(const id of ids){
    if(!available(id))continue
    delete prefs.changes[id]
    prefs.versions[id]=versionOf(get(id))
  }
  resumeVisible=false
  save()
  drawRecovery()
}
function resumeWork(){
  if(prefs.tray.length||prefs.draft)showPanel('tray')
  else if(sessionLast&&get(sessionLast))inspect(sessionLast)
}
function captureOrder(ids){
  const before=prefs.previousOrder||prefs.tray
  if(!prefs.draft.trim()||!before.length)return null
  return before.every((id,i)=>id===ids[i])?null:before.slice()
}
function orderReview(){
  const old=prefs.previousOrder
  if(!old||!prefs.tray.length)return null
  const now=new Map()
  prefs.tray.forEach((id,i)=>now.set(id,i+1))
  const diff=[]
  let removed=0
  for(let i=0;i<old.length;i++){
    const position=now.get(old[i])
    if(position===i+1)continue
    if(!position)removed++
    diff.push(i)
  }
  const count=diff.length
  function row(n){
    const i=diff[n], id=old[i]
    const label=(i+1)+' → '+(now.get(id)||'已移除')+'　'+referenceName(id)
    return `<div role="listitem" aria-posinset="${n+1}" aria-setsize="${count}" title="${esc(label)}">${esc(label)}</div>`
  }
  const large=count>ItemWindow.limit
  const shift=removed===1&&old.length===now.size+1&&!now.has(old[diff[0]])&&
    diff.every((i,n)=>!n||now.get(old[i])===i)
  const summary=shift?`移除第 ${diff[0]+1} 份，后面 ${count-1} 份编号前移一位。`:
    [removed&&`移除 ${removed} 份`,count>removed&&`${count-removed} 份编号有变化`].filter(Boolean).join('，')+'。'
  const list=`<div class="orderDiff" tabindex="0" role="region" aria-label="编号变化明细">
    <div role="list" class="orderRows">${large?'':diff.map((_,n)=>row(n)).join('')}</div></div>`
  const html=`<div class="review">
    <strong>请核对修改要求中的编号</strong>
    ${large?`<div>${summary}</div><details><summary>查看全部 ${count} 条变化</summary>${list}</details>`:list}
    ${btn('acceptOrder','check','确认新顺序','secondary small',prefs.tray.some(id=>!available(id))?'disabled':'')}</div>`
  return {html,count,row}
}
function populateReview(review,position){
  const details=$('.review details')
  if(!details)return
  const view=details.querySelector('.orderDiff')
  function mount(){
    if(!details.open||!details.isConnected||orderWindow)return
    orderWindow=new ItemWindow(view,view.firstElementChild)
    orderWindow.reset(review.count,review.row,position||0)
  }
  details.addEventListener('toggle',mount)
  view.addEventListener('keydown',e=>{
    if(e.key!=='Home'&&e.key!=='End')return
    e.preventDefault()
    mount()
    orderWindow.reveal(e.key==='Home'?0:review.count-1)
  })
  if(position!==null){details.open=true;mount()}
}
function blockedPrompt(){
  return !prefs.tray.length||!!prefs.previousOrder||prefs.tray.some(id=>!available(id))
}
function carryOver(){
  if(!previousTray)return
  // A reference from another root is just a slot. It can only be reconnected
  // to a file indexed in this library, never opened using an old absolute path.
  for(const [id,name] of previousTray.names){
    if(!prefs.versions[id]&&!get(id))prefs.versions[id]={name}
  }
  // Relinking fills the slots. Only an explicit confirmation resolves a pending reorder.
  changeTray(previousTray.ids.slice(),'已带入上个资料库的要求与引用',previousTray.draft,'',previousTray.order?.slice()||null)
}

async function copyChecked(action,id){
  if(action==='prompt'&&blockedPrompt()){
    showPanel('tray')
    toast('请先处理缺件并确认引用顺序')
    return
  }
  const ids=action==='file'||action==='path'?[id]:
    action==='copyChosen'?chosenIDs():tray().map(a=>a.id)
  const conflict=ids.find(k=>conflicts.has(k))
  if(conflict){repairReference(conflict);return}
  if(!ids.length||ids.some(k=>!get(k))){toast('有文件已移走，请重新选择');return}
  const text=action==='prompt'?promptFor(tray()):action==='path'?get(id).path:null
  const snapshot=scanSignature, state=edited, originalProfile=profileID
  await flushWrites()
  const selectionChanged=action==='copyChosen'&&ids.join()!==chosenIDs().join()
  if(selectionChanged||snapshot!==scanSignature||originalProfile!==profileID||state!==edited||switching){
    toast('资料或选择已变动，请核对后重新复制')
    return
  }
  try{
    if(text!==null)await api('text',{ids,text,revision:snapshot})
    else await api('files',{ids,revision:snapshot})
    if((action==='prompt'||action==='files')&&originalProfile===profileID&&state===edited){
      const changed=changeSummary(ids)
      if(changed||newerPair(ids))acknowledgeChanges(ids)
      if(changed&&panelKind==='tray'&&el.panel.open)refreshPanel()
    }
    toast(action==='prompt'?'续作指令已复制，去本机 Codex 粘贴即可':action==='path'?'已复制文件路径':'已复制 '+ids.length+' 项，可直接粘贴')
  }catch(err){
    const message=err.message||String(err)
    if(message.includes('文件已变动')){
      await refreshLibrary()
      const problem=ids.find(k=>conflicts.has(k))
      if(problem)repairReference(problem)
    }
    toast(message)
  }
}
