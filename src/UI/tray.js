'use strict'

// Plans and undo entries contain references only. Missing files keep their slots.
let trayUndo=null, deletedPlan=null

function trayBody(picks,review){
  const ids=prefs.tray
  const missing=ids.filter(id=>!get(id)).length
  const summary=changeSummary(ids)
  const changes=ids.filter(id=>available(id)&&prefs.changes[id])
  const warning=missing?`<div class="notice warning"><span>${missing} 项${unreadable?'暂未读到':'不在当前资料库'}，已保留编号。</span>${unreadable?btn('refresh','refresh','重试','plain link small'):btn('forgetMissing',null,'移除缺件','plain link small')}</div>`:''
  const updates=ids.length&&!missing&&summary?`<div class="notice fileChanges"><span>${esc(summary)}</span>${changes.length?btn('acceptChanges','check','已核对','plain link small'):''}</div>`:''
  const undo=trayUndo?`<div class="notice">${esc(trayUndo.message)}${btn('undoTray','undo','撤销','plain link small')}</div>`:''
  const carry=previousTray?btn('carryOver','undo','带入「'+previousTray.name+'」的要求与引用','plain link small'):''
  if(!ids.length&&!prefs.draft){
    return undo+`<div class="empty">${icon('tray',40)}<h3>从一份想继续改的作品开始</h3><p>点封面上的加号，或用「多选」一次加入几份文件。常用的参考文件和修改要求可以一起存为方案。</p>${btn('close',null,'去选作品','primary')}${carry}</div>`
  }
  return undo+warning+updates+`
    <div class="trayHead"><strong>${ids.length?'参考文件 · '+ids.length:'已保留修改要求'}</strong>
    ${comparable(picks)?btn('compare','compare','对比画面','link plain small'):''}
    ${ids.length?btn('removeFiles',null,'只移除文件','plain small',prefs.draft?'':'hidden'):''}
    ${btn('clearTray',null,'新建空白续作','plain small')}</div>
    ${ids.length?'<div class="picks"><div class="pickRows" role="list" aria-label="按指令中的引用顺序排列"></div></div>':
      btn('close','plus','去选作品','secondary small')}
    ${review?.html||''}
    <label for="draft">这次想怎么改？</label>
    <textarea id="draft" maxlength="3000" rows="4" placeholder="比如，保留第一版的构图，换成第二版的配色。">${esc(prefs.draft)}</textarea>
    ${ids.length?'<details id="promptDetails"><summary>查看完整指令</summary><pre id="prompt"></pre></details>':''}
    <div id="nameEntry" hidden><label for="planName">方案名称</label>
      <div class="buttons"><input id="planName" type="text" maxlength="60" placeholder="如，海报第二版" autocomplete="off">
      ${btn('cancelName',null,'取消','plain')}${btn('savePlan',null,'保存','primary')}</div>
      <p>保存文件顺序和修改要求。重新打开时，会使用原文件及最新备注。</p>
    </div>${carry?`<div class="carry">${carry}</div>`:''}`
}
function trayFooter(picks){
  if(!prefs.tray.length)return ''
  const disable=blockedPrompt()?'disabled':''
  return `<div class="footButtons">
    ${btn('namePlan','bookmark','保存方案','secondary',disable)}
    ${btn('files','copy',picks.length<prefs.tray.length?'仅复制可用文件':'复制文件','secondary',picks.length?'':'disabled')}
    ${btn('prompt','copy','复制续作指令','primary',disable)}
  </div>`
}
function syncTrayFooter(){
  const disabled=blockedPrompt()
  for(const button of $$('#panel .footButtons button')){
    button.disabled=button.dataset.act==='files'?!prefs.tray.some(available):disabled
  }
}
function pickRow(key,i,total){
  const a=available(key), id=dataID(key), marker=prefs.changes[key]
  const row=a?`<button class="pickTitle" data-act="trayItem" ${id} title="${esc(shortPath(a))}">${media(a,'tiny')}<div><b>${esc(a.name)}</b>
    <span>${esc(marker?.type==='moved'?'已移动 · 原名 '+marker.from:marker?'文件已更新 · '+firstTitle(a):a.distinction||firstTitle(a))}</span></div></button>`:
    `<button class="pickTitle problem" data-act="repair" ${id}><span class="tiny">${icon('folder',22)}</span>
      <div><b>${esc(referenceName(key))}</b><span>${conflicts.has(key)?'同名文件已被替换':unreadable?'暂未读到，请重试':'找不到原件'}</span></div></button>
      ${btn('repair',null,conflicts.has(key)?'核对原件':'重新定位','plain link small',id)}`
  return `<div class="pick" role="listitem" aria-posinset="${i+1}" aria-setsize="${total}">
    <span class="sequence">${i+1}</span>${row}
    <div class="reorder">${mini('moveUp','up','上移',id+(i?'':' disabled'))}${mini('moveDown','down','下移',id+(i<total-1?'':' disabled'))}${mini('unmark','x','从续作台移除',id)}</div>
  </div>`
}
function populateTray(position=0){
  const ids=prefs.tray
  if(!ids.length)return
  const view=$('.picks')
  trayWindow=new ItemWindow(view,view.firstElementChild)
  trayWindow.reset(ids.length,i=>pickRow(ids[i],i,ids.length),position)
  $('#promptDetails').addEventListener('toggle',e=>{
    if(!e.target.open)return
    updatePrompt()
    if(e.target.isConnected)e.target.scrollIntoView({block:'nearest'})
  })
}
function updatePrompt(){
  if($('#promptDetails')?.open)$('#prompt').textContent=promptFor(prefs.tray.map(available))
}
function reorderTray(id,delta){
  const ids=prefs.tray.slice()
  const index=ids.indexOf(id), target=index+delta
  if(index<0||!ids[target])return
  ;[ids[index],ids[target]]=[ids[target],ids[index]]
  changeTray(ids,'已调整参考文件顺序')
  const row=trayWindow.reveal(target)
  const control=row.querySelector(delta>0?'[data-act=moveDown]':'[data-act=moveUp]')
  ;(control.disabled?row.querySelector('.reorder button:enabled'):control).focus({preventScroll:true})
}
function stashVersions(ids){
  return ids.map(id=>[id,prefs.references[id],prefs.versions[id],prefs.changes[id]])
}
function restoreVersions(stash){
  for(const [id,identity,version,change] of stash){
    if(identity&&!prefs.references[id])prefs.references[id]=identity
    if(version&&!prefs.versions[id])prefs.versions[id]=version
    if(change&&!prefs.changes[id])prefs.changes[id]=change
  }
  reconcileReferences(lookup)
}
function changeTray(ids,message,draft,title='',order=draft===undefined?captureOrder(ids):null){
  const prior=prefs.previousOrder
  const stash=stashVersions(prior?[...new Set([...prefs.tray,...prior])]:prefs.tray)
  trayUndo={ids:prefs.tray.slice(),message,draft:prefs.draft,title:prefs.planTitle,order:prior,stash}
  replaceTray(ids,draft??prefs.draft,title,order)
}
function replaceTray(ids,draft,title,order,stash){
  Object.assign(prefs,{tray:ids,draft,planTitle:title,previousOrder:order})
  if(stash)restoreVersions(stash)
  indexPrefs()
  // Let the visible rows paint before serializing a large tray. Copy, switch and quit
  // always flush pending edits, including an immediate undo.
  if(ids.length>ItemWindow.limit||order?.length>ItemWindow.limit)scheduleWrite(32)
  else save()
  drawDock()
  drawRecovery()
  if(!choosing)for(const hit of el.grid.querySelectorAll('.hit'))updateTile(hit.dataset.id)
  if(el.detail.open)updateDetailActions(false)
  showPanel('tray')
}
function undoTray(){
  if(!trayUndo)return
  const {ids,draft,title,order,stash}=trayUndo
  trayUndo=null
  replaceTray(ids,draft,title,order,stash)
}
function namePlan(open){
  if(open&&blockedPrompt())return
  $('#nameEntry').hidden=!open
  $('#panel .footButtons').hidden=open
  if(open){
    const field=$('#planName')
    field.value=firstTitle(tray()[0]).slice(0,60)
    field.select()
    field.focus()
    $('#nameEntry').scrollIntoView({block:'nearest'})
  }else $('#panel [data-act=namePlan]').focus()
}
async function savePlan(){
  const title=$('#planName').value.trim()
  if(!title||prefs.plans.some(p=>trim(p.title)===trim(title))){
    $('#planName').select()
    toast(title?'已有同名方案，请换个名称':'请填写方案名称')
    return
  }
  if(blockedPrompt()){toast('请先确认参考文件和顺序');return}
  const plan={title,ids:prefs.tray.slice(),draft:prefs.draft}
  const button=$('[data-act=savePlan]')
  if(button.disabled)return
  button.disabled=true
  const previous=prefs.planTitle
  prefs.plans.unshift(plan)
  prefs.planTitle=title
  try{
    await persist()
    if(button.isConnected&&el.panel.open){
      showPanel('tray')
      toast('已保存「'+title+'」')
    }
  }catch(e){
    prefs.plans=prefs.plans.filter(p=>p!==plan)
    prefs.planTitle=previous
    rememberReferences()
    button.disabled=false
    report(e)
  }
}
function plansBody(){
  const undo=deletedPlan?`<div class="notice">已移除方案${btn('undoDelete','undo','撤销','plain link small')}</div>`:''
  if(!prefs.plans.length)return undo+`<div class="empty">${icon('bookmark',40)}<h3>还没有保存方案</h3><p>把常用的几份文件和修改要求存成一个方案，下次可以一起打开。</p>${btn('tray',null,'回到续作台','secondary')}</div>`
  return undo+'<p class="planHint">打开方案会替换续作台的文件和修改要求，可以撤销。</p>'+prefs.plans.map((plan,i)=>{
    const status=changeSummary(plan.ids)||plan.ids.length+' 项'
    return `<div class="plan"><div><b>${esc(plan.title)}</b><span>${esc(status)}${plan.draft?' · '+esc(plan.draft):''}</span></div>
      ${desktop?btn('exportPlan',null,'导出','plain small','data-plan="'+i+'" aria-label="导出方案「'+esc(plan.title)+'」"'):''}
      ${btn('loadPlan',null,'打开','plain link small','data-plan="'+i+'"')}
      ${mini('deletePlan','x','移除方案','data-plan="'+i+'"')}</div>`
  }).join('')
}
function loadPlan(i){
  const plan=prefs.plans[i]
  if(!plan?.ids.length)return
  changeTray(plan.ids.slice(),'已打开「'+plan.title+'」',plan.draft,plan.title)
}
function removePlan(i){
  if(i===undefined){
    if(!deletedPlan)return
    const {plan}=deletedPlan
    const name=suggestedTitle(plan.title)
    if(name!==plan.title&&prefs.planTitle===plan.title&&prefs.draft===plan.draft&&
       prefs.tray.length===plan.ids.length&&plan.ids.every((id,i)=>id===prefs.tray[i]))prefs.planTitle=name
    plan.title=name
    prefs.plans.splice(deletedPlan.i,0,plan)
    restoreVersions(deletedPlan.stash)
    deletedPlan=null
  }else deletedPlan={i,stash:stashVersions(prefs.plans[i].ids),plan:prefs.plans.splice(i,1)[0]}
  save()
  showPanel('plans')
}
