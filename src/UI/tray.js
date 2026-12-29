'use strict'

// A plan stores references and an instruction, never a copy of the source files.
let trayUndo=null, deletedPlan=null

function trayBody(picks){
  const missing=prefs.tray.length-picks.length
  const warning=missing?`<div class="notice">${missing} 项不在当前资料库，复制时会跳过。${btn('forgetMissing',null,'移除这几项','plain link small')}</div>`:''
  const undo=trayUndo?`<div class="notice">${esc(trayUndo.message)}${btn('undoTray','undo','撤销','plain link small')}</div>`:''
  const empty=`<div class="empty">${icon('tray',40)}<h3>从一份想继续改的作品开始</h3><p>点封面上的加号，或用「多选」一次加入几份文件。下次还要用的文件和修改要求，可以一起存为方案。</p>${btn('close',null,'去选作品','primary')}</div>`
  if(!picks.length)return undo+warning+empty
  return undo+warning+`
    <div class="trayHead"><strong>参考文件 · ${picks.length}</strong>
    ${comparable(picks)?btn('compare','compare','对比画面','link plain small'):''}${btn('clearTray',null,'清空','plain small')}</div>
    <div class="picks"><div class="pickRows" role="list" aria-label="按指令中的引用顺序排列"></div></div>
    <label for="draft">这次想怎么改？</label>
    <textarea id="draft" maxlength="3000" rows="4" placeholder="比如，保留第一版的构图，换成第二版的配色。">${esc(prefs.draft)}</textarea>
    <details id="promptDetails"><summary>查看完整指令</summary><pre id="prompt"></pre></details>
    <div class="footButtons">${btn('namePlan','bookmark','保存方案','secondary')}${btn('files','copy','复制文件','secondary')}${btn('prompt','copy','复制续作指令','primary')}</div>
    <div id="nameEntry" hidden><label for="planName">方案名称</label>
      <div class="buttons"><input id="planName" type="text" maxlength="60" placeholder="如，海报第二版" autocomplete="off">
      ${btn('cancelName',null,'取消','plain')}${btn('savePlan',null,'保存','primary')}</div>
      <p>保存文件顺序和修改要求。重新打开时，会使用原文件及最新备注。</p>
    </div>`
}
function pickRow(a,i,total){
  const id=dataID(a.id)
  return `<div class="pick" role="listitem" aria-posinset="${i+1}" aria-setsize="${total}">
    <span class="sequence">${i+1}</span>
    <button class="pickTitle" data-act="trayItem" ${id} title="${esc(a.name)}">${media(a,'tiny')}<div><b>${esc(a.name)}</b><span>${esc(firstTitle(a))}</span></div></button>
    <div class="reorder">${mini('moveUp','up','上移',id+(i?'':' disabled'))}${mini('moveDown','down','下移',id+(i<total-1?'':' disabled'))}${mini('unmark','x','从续作台移除',id)}</div>
  </div>`
}
function populateTray(picks,position=0){
  if(!picks.length)return
  const view=$('.picks')
  trayWindow=new ItemWindow(view,view.firstElementChild)
  trayWindow.reset(picks.length,i=>pickRow(picks[i],i,picks.length),position)
  $('#promptDetails').addEventListener('toggle',updatePrompt)
}
function updatePrompt(){
  if($('#promptDetails')?.open)$('#prompt').textContent=promptFor(tray())
}
function reorderTray(id,delta){
  const picks=tray()
  const index=picks.findIndex(a=>a.id===id), target=index+delta
  if(index<0||!picks[target])return
  // Preserve absent references in their original slots.
  const i=prefs.tray.indexOf(id), j=prefs.tray.indexOf(picks[target].id)
  ;[prefs.tray[i],prefs.tray[j]]=[prefs.tray[j],prefs.tray[i]]
  save()
  const order=tray()
  trayWindow.reset(order.length,k=>pickRow(order[k],k,order.length),$('.picks').scrollTop)
  const row=trayWindow.reveal(target)
  const control=row.querySelector(delta>0?'[data-act=moveDown]':'[data-act=moveUp]')
  ;(control.disabled?row.querySelector('.reorder button:enabled'):control).focus({preventScroll:true})
  updatePrompt()
}
function changeTray(ids,message,draft){
  trayUndo={ids:prefs.tray.slice(),message,draft:draft===undefined?undefined:prefs.draft}
  replaceTray(ids,draft)
}
function replaceTray(ids,draft){
  prefs.tray=ids
  if(draft!==undefined)prefs.draft=draft
  indexPrefs()
  save()
  drawDock()
  if(!choosing)for(const hit of el.grid.querySelectorAll('.hit'))updateTile(hit.dataset.id)
  if(el.detail.open)updateDetailActions(false)
  showPanel('tray')
}
function undoTray(){
  if(!trayUndo)return
  const {ids,draft}=trayUndo
  trayUndo=null
  replaceTray(ids,draft)
}
function namePlan(open){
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
  const plan={title,ids:tray().map(a=>a.id),draft:prefs.draft}
  if(!plan.ids.length){toast('请先加入参考文件');return}
  const button=$('[data-act=savePlan]')
  button.disabled=true
  prefs.plans.unshift(plan)
  try{
    await persist()
    if(button.isConnected&&el.panel.open){
      showPanel('tray')
      toast('已保存「'+title+'」')
    }
  }catch(e){
    prefs.plans=prefs.plans.filter(p=>p!==plan)
    rememberReferences()
    button.disabled=false
    report(e)
  }
}
function plansBody(){
  const undo=deletedPlan?`<div class="notice">已移除方案${btn('undoDelete','undo','撤销','plain link small')}</div>`:''
  if(!prefs.plans.length)return undo+`<div class="empty">${icon('bookmark',35)}<h3>还没有保存方案</h3><p>把常用的几份文件和修改要求存成一个方案，下次可以一起打开。</p>${btn('tray',null,'回到续作台','secondary')}</div>`
  return undo+`<p class="planHint">打开方案会替换续作台的文件和修改要求，可以撤销。</p>`+prefs.plans.map((plan,i)=>{
    const present=plan.ids.filter(get).length
    const unavailable=present!==plan.ids.length
    const status=unavailable?`${plan.ids.length-present} 项不在当前资料库`:`${present} 项`
    return `<div class="plan"><div><b>${esc(plan.title)}</b><span>${status}${plan.draft?' · '+esc(plan.draft):''}</span></div>
      ${btn('loadPlan',null,unavailable&&present?'打开可用项':'打开','plain link small','data-plan="'+i+'"'+(present?'':' disabled'))}
      ${mini('deletePlan','x','移除方案','data-plan="'+i+'"')}</div>`
  }).join('')
}
function loadPlan(i){
  const plan=prefs.plans[i], ids=plan?.ids.filter(get)
  if(!ids?.length)return
  changeTray(ids,'已打开「'+plan.title+'」',plan.draft)
}
function removePlan(i){
  if(i===undefined){
    if(!deletedPlan)return
    prefs.plans.splice(deletedPlan.i,0,deletedPlan.plan)
    deletedPlan=null
  }else deletedPlan={i,plan:prefs.plans.splice(i,1)[0]}
  save()
  showPanel('plans')
}
