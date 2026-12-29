'use strict'

// Portable plans describe numbered slots. Only the native picker accesses
// a .shizuo file. Only IDs from the current library can fill these slots.
let transfer=null, transferBusy=false, transferTask=null

function portableName(id){
  return referenceName(id).split(/[\\/]/).pop().replaceAll(':','：')
}
function suggestedTitle(original){
  const taken=new Set(prefs.plans.map(plan=>trim(plan.title)))
  if(!taken.has(trim(original)))return original
  for(let i=2;;i++){
    const suffix=' ('+i+')'
    const title=original.slice(0,60-suffix.length).replace(/[\uD800-\uDBFF]$/,'')+suffix
    if(!taken.has(trim(title)))return title
  }
}
function checkPlan(data){
  const text=(s,max)=>typeof s==='string'&&s.length<=max&&!s.includes('\0')
  if(!data||data.format!=='shizuo.plan'||data.version!==1||!text(data.title,60)||!data.title.trim()||
     !text(data.draft,3000)||!Array.isArray(data.files)||!data.files.length||data.files.length>10000||
     data.files.some(f=>!f||!text(f.name,512)||!f.name.trim()||/[\\/:]/.test(f.name)||f.note!==undefined&&!text(f.note,600))){
    throw Error('无法读取方案，请选择拾作导出的 .shizuo 文件')
  }
}
async function beginTransfer(index){
  if(!desktop||transferBusy||panelKind!=='plans')return
  const importing=index===undefined
  const plan=prefs.plans[index]
  const profile=profileID
  transferBusy=true
  try{
    if(scanning)await scanning
    if(profile!==profileID||panelKind!=='plans')return
    if(importing&&error)throw Error('请先恢复资料库访问，再导入方案')
    if(!importing&&!plan?.ids.length)return
    const data=importing?await api('importPlan'):{
      format:'shizuo.plan',version:1,title:plan.title,draft:plan.draft||'',
      files:plan.ids.map(id=>({name:portableName(id),note:prefs.note[id]||undefined}))
    }
    if(!data||profile!==profileID||panelKind!=='plans')return
    checkPlan(data)
    const ids=Array(data.files.length).fill('')
    const used=new Set()
    if(importing){
      // Suggest only one-to-one name matches. Nothing is saved until the
      // complete list is reviewed and explicitly confirmed.
      const unique=new Map(), repeats=new Map()
      for(const file of all){
        if(!available(file.id))continue
        const key=trim(file.name)
        unique.set(key,unique.has(key)?null:file.id)
      }
      for(const f of data.files)repeats.set(trim(f.name),(repeats.get(trim(f.name))||0)+1)
      data.files.forEach((file,i)=>{
        const key=trim(file.name), id=unique.get(key)
        if(id&&repeats.get(key)===1){ids[i]=id;used.add(id)}
      })
    }
    transfer={data,importing,profile,revision:scanSignature,ids,used,localIDs:plan?.ids}
    showTransfer()
  }finally{transferBusy=false;resumeRefresh()}
}
function showTransfer(){
  const {data,importing}=transfer
  const notes=data.files.filter(f=>f.note).length
  const title=importing?suggestedTitle(data.title):data.title
  panelKind=importing?'importPlan':'exportPlan'
  el.panel.className='transfer'
  const info=importing?'请核对本库原件。保存为新方案后，当前续作台保持不变。':
    '仅保存方案名、修改要求和有序文件名。原件和本机路径不会自动加入。'
  const preview=importing?`<div class="titleField"><label for="importTitle">方案名称</label><input id="importTitle" type="text" maxlength="60" autocomplete="off" value="${esc(title)}"></div>
    ${title!==data.title?'<p>方案重名，已建议新名称。</p>':''}`:`<h3>${esc(title)}</h3>`
  const option=notes?`<div class="noteOption"><input type="checkbox" id="includeNotes">
    <label for="includeNotes">${importing?'导入备注，保留已有备注':'同时导出 '+notes+' 条备注'}</label></div>
    <details><summary>查看备注</summary><pre class="notePreview" tabindex="0"></pre></details>`:''
  replaceBody(el.panel,`<div class="dialogTop"><h2>${importing?'导入方案':'导出方案'}</h2>
    ${mini('close','x','取消并返回已存方案')}</div>
    <div class="panelBody">
      ${preview}<p>${info}</p>
      ${data.draft?`<details ${innerHeight>=660?'open':''}><summary>查看修改要求</summary><pre tabindex="0">${esc(data.draft)}</pre></details>`:''}
      <div class="transferHead"><h3>参考文件 · ${data.files.length}</h3><span id="linkedCount" role="status"></span></div>
      <div class="picks" role="group" tabindex="0" aria-label="方案中的参考文件"><div class="pickRows" role="list"></div></div>
      ${option}
      <p>${importing?'请先检查方案来源、修改要求和备注。':'明文保存，请检查私人信息并使用新文件名。'}</p>
      <p id="transferProblem" role="alert" hidden></p>
    </div>
    <div class="footButtons">${btn('close',null,'取消','secondary')}
    ${btn('finishTransfer',null,importing?'确认关联并保存':'选择保存位置…','primary')}</div>`)
  const view=$('#panel .picks')
  trayWindow=new ItemWindow(view,view.firstElementChild)
  $('#panel .noteOption+details')?.addEventListener('toggle',e=>{
    const pre=e.target.querySelector('pre')
    pre.textContent=e.target.open?data.files.map((f,i)=>f.note?(i+1)+'. '+f.name+'\n'+f.note:'').filter(Boolean).join('\n\n'):''
  })
  drawSlots()
  ;(importing?$('#importTitle'):$('#panel .picks')).focus({preventScroll:true})
}
function drawSlots(focus=-1){
  const {data,ids,used,importing}=transfer
  const view=$('#panel .picks')
  trayWindow.reset(ids.length,i=>{
    const file=data.files[i], local=available(importing?ids[i]:transfer.localIDs[i])
    const description=local?shortPath(local):importing?'待选择本库原件':'本机未找到原件'
    const args=`data-slot="${i}" aria-label="为第 ${i+1} 份${esc(file.name)}选择本库原件"`
    return `<div class="pick" role="listitem" aria-posinset="${i+1}" aria-setsize="${ids.length}">
      <span class="sequence">${i+1}</span>
      <div class="slotText"><b title="${esc(file.name)}">${esc(file.name)}</b>
      <span class="${local?'':'unresolved'}" title="${esc(description)}">${esc(description)}</span></div>
      ${importing?btn('chooseSlot',null,local?'更换':'选择原件','plain link small',args):''}
      ${importing&&local?mini('clearSlot','x','清除第 '+(i+1)+' 份关联','data-slot="'+i+'"'):''}</div>`
  },view.scrollTop)
  if(importing){
    const remaining=ids.length-used.size
    $('#linkedCount').textContent=remaining?remaining+' 份待选择':'已选齐，请核对'
    if(focus>=0)trayWindow.reveal(focus)?.querySelector('button')?.focus({preventScroll:true})
  }
  transferReady()
}
function transferReady(){
  const button=$('#panel [data-act=finishTransfer]')
  if(!button||!transfer)return
  const {importing,ids,used}=transfer
  button.disabled=el.panel.hasAttribute('aria-busy')||importing&&(used.size!==ids.length||!$('#importTitle').value.trim())
}
function chooseSlot(i){
  if(!transfer?.importing||!transfer.data.files[i])return
  transfer.slot=i
  const name=transfer.data.files[i].name
  delete el.repair.dataset.id
  replaceBody(el.repair,`<div class="dialogTop"><h2>为第 ${i+1} 份选择原件</h2>${mini('close','x','关闭 (Esc)')}</div>
    <div class="panelBody"><h3>${esc(name)}</h3><p>请核对目录。已用于其他编号或尚待核对的文件不会列出。</p>
    <label for="transferQuery">按文件名或项目查找</label>
    <input id="transferQuery" type="search" placeholder="输入文件名或项目" autocomplete="off">
    <div id="candidates"></div></div>`)
  slotCandidates()
  $('#transferQuery').focus()
}
function slotCandidates(){
  const {slot,data,ids,used}=transfer
  const name=trim(data.files[slot].name)
  const words=trim($('#transferQuery').value).split(/\s+/).filter(Boolean)
  const exact=[],others=[]
  for(const a of all){
    if(!available(a.id)||used.has(a.id)&&ids[slot]!==a.id)continue
    if(!words.every(w=>a.searchText.includes(w)||trim(shortPath(a)).includes(w)))continue
    const list=trim(a.name)===name?exact:others
    if(list.length<41)list.push(a)
    if(exact.length===41)break
  }
  const results=exact.concat(others)
  const node=$('#candidates')
  node.innerHTML=results.slice(0,40).map(a=>`<button class="candidate" data-act="assignSlot" ${dataID(a.id)}>
    ${icon(a.folder?'folder':categoryOf(a),17)}<span><b>${esc(a.name)}</b><small>${esc(shortPath(a))}</small></span>
    ${icon(ids[slot]===a.id?'check':'right',15)}</button>`).join('')+
    (!results.length?'<p>没有可用文件，请换个关键词或检查资料库范围。</p>':
      results.length>40?'<p>先列出 40 份文件，请输入项目或文件名缩小范围。</p>':'')
  node.scrollTop=0
}
function assignSlot(i,id){
  const {ids,used}=transfer
  if(id&&(!available(id)||used.has(id)&&ids[i]!==id))return
  used.delete(ids[i])
  ids[i]=id
  if(id)used.add(id)
  if(el.repair.open)exitDialog(el.repair)
  drawSlots(i)
}
async function saveImportedPlan(includeNotes){
  const {data,ids,used,revision,profile}=transfer
  const title=$('#importTitle').value.trim()
  if(!title||prefs.plans.some(p=>trim(p.title)===trim(title))){
    $('#importTitle').select()
    throw Error(title?'已有同名方案，请换个名称':'请填写方案名称')
  }
  if(used.size!==ids.length||ids.some(id=>!available(id))||revision!==scanSignature||profile!==profileID){
    throw Error('资料库已变化，请重新导入并核对原件')
  }
  await flushWrites()
  await api('confirmPlan',{ids,revision})
  const plan={title,ids:ids.slice(),draft:data.draft}
  const notes=[]
  if(includeNotes)data.files.forEach(({note},i)=>{
    if(note?.trim()&&!Object.hasOwn(prefs.note,ids[i]))notes.push([ids[i],note])
  })
  const before=edited
  prefs.plans.unshift(plan)
  for(const [id,note] of notes)prefs.note[id]=note
  try{
    await persist()
  }catch(e){
    prefs.plans=prefs.plans.filter(p=>p!==plan)
    for(const [id,note] of notes)if(prefs.note[id]===note)delete prefs.note[id]
    rememberReferences()
    // The failed import had no prior unsaved edits. Keep the form available
    // for retry, and never offer to save a rolled-back plan in the background.
    if(edited===before+1){edited=stored;saveFailure='';showSaveState()}
    throw e
  }
  drawGrid()
  if(el.detail.open&&notes.some(([id])=>id===detailID))refreshDetail()
  return '已导入「'+title+'」'+(includeNotes?'，新增 '+notes.length+' 条备注':'')
}
async function finishTransfer(){
  if(!transfer||transferBusy)return
  const problem=$('#transferProblem')
  problem.hidden=true
  const {data,importing}=transfer
  const includeNotes=!!$('#includeNotes')?.checked
  transferBusy=true
  el.panel.setAttribute('aria-busy','true')
  const controls=$$('#panel button:enabled,#panel input:enabled')
  for(const node of controls)node.disabled=true
  try{
    let message
    if(importing)message=await saveImportedPlan(includeNotes)
    else{
      const files=data.files.map(({name,note})=>includeNotes&&note?{name,note}:{name})
      if(!await api('exportPlan',{data:JSON.stringify({...data,files})}))return
      message='已导出方案「'+data.title+'」'
    }
    transfer=null
    showPanel('plans')
    toast(message)
  }catch(e){
    problem.textContent=e.message||String(e)
    problem.hidden=false
    problem.scrollIntoView({block:'nearest'})
  }finally{
    transferBusy=false
    el.panel.removeAttribute('aria-busy')
    for(const node of controls)node.disabled=false
    transferReady()
    resumeRefresh()
  }
}
