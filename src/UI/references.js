'use strict'

// An occupied path is not proof that the referenced file is still there.
// Until resolved, keep all annotations on the original, never the replacement.
const conflicts=new Map()
const available=id=>conflicts.has(id)?undefined:get(id)
function referencedIDs(){
  return new Set([...prefs.stars,...prefs.recents,...prefs.tray,...(prefs.previousOrder||[]),...Object.keys(prefs.note),
    ...Object.values(prefs.covers),...prefs.plans.flatMap(plan=>plan.ids)])
}
function referenceName(id){
  return prefs.versions[id]?.name||available(id)?.name||'待找回的原件'
}
function versionOf(a){
  return {name:a.name,modified:a.modified,bytes:a.bytes,latest:groups.get(a.root)?.[0]?.modified||a.modified}
}

// Keep only metadata for selected files. Never serialize previews or indexed text.
function rememberReferences(){
  const references={},versions={},changes={}
  for(const id of referencedIDs()){
    const file=available(id)
    const identity=file?file.identity:prefs.references[id]
    if(identity)references[id]=identity
    const version=prefs.versions[id]||(file&&versionOf(file))
    if(version)versions[id]=version
    if(prefs.changes[id])changes[id]=prefs.changes[id]
  }
  Object.assign(prefs,{references,versions,changes})
}

function redirectReferences(replacements){
  if(!replacements.size)return
  const swap=id=>replacements.get(id)||id
  const rewrite=ids=>[...new Set(ids.map(swap))]
  for(const key of ['stars','recents','tray'])prefs[key]=rewrite(prefs[key])
  if(prefs.previousOrder)prefs.previousOrder=prefs.previousOrder.map(swap)
  for(const plan of prefs.plans)plan.ids=rewrite(plan.ids)
  if(deletedPlan)deletedPlan.plan.ids=rewrite(deletedPlan.plan.ids)
  if(trayUndo){
    trayUndo.ids=rewrite(trayUndo.ids)
    if(trayUndo.order)trayUndo.order=trayUndo.order.map(swap)
  }
  for(const [oldID,newID] of replacements){
    for(const records of [prefs.note,prefs.references,prefs.versions,prefs.changes]){
      if(Object.hasOwn(records,oldID)){
        records[newID]=records[oldID]
        delete records[oldID]
      }
    }
    for(const pending of [trayUndo,deletedPlan]){
      const entry=pending?.stash.find(row=>row[0]===oldID)
      if(entry)entry[0]=newID
    }
    conflicts.delete(oldID)
  }
  for(const [root,id] of Object.entries(prefs.covers)){
    if(!replacements.has(id))continue
    const file=get(swap(id))
    delete prefs.covers[root]
    if(file&&!prefs.covers[file.root])prefs.covers[file.root]=file.id
  }
  const next=Array.from(chosen,([id,original])=>[swap(id),replacements.has(id)?get(swap(id))?.identity:original])
  chosen.clear()
  for(const [id,identity] of next)chosen.set(id,identity)
  detailID=swap(detailID)
  detailSet=rewrite(detailSet)
  selected=swap(selected)
  sessionLast=swap(sessionLast)
  rangeStart=swap(rangeStart)
  indexPrefs()
}

function reconcileReferences(previous){
  const tracked=referencedIDs()
  const byIdentity=new Map(), absent=new Map(), replacements=new Map()
  let changed=false
  function unique(map,key,value){
    if(key)map.set(key,map.has(key)?null:value)
  }
  conflicts.clear()
  for(const a of all)unique(byIdentity,a.identity,a)
  for(const id of new Set([...tracked,...chosen.keys(),...(trayUndo?.ids||[])])){
    const file=get(id), old=prefs.references[id]||chosen.get(id)||previous.get(id)?.identity
    if(!file){unique(absent,old,id);continue}
    if(old&&old!==file.identity){
      conflicts.set(id,byIdentity.get(old)||null)
      continue
    }
    if(!tracked.has(id))continue
    const prior=prefs.versions[id]
    if(!prior||file.identity!==prefs.references[id])changed=true
    if(prior&&prior.modified!=null&&(prior.modified!==file.modified||prior.bytes!==file.bytes)){
      prefs.changes[id]={type:'updated'}
      prefs.versions[id]=versionOf(file)
      changed=true
    }
  }
  for(const [identity,id] of absent){
    const file=byIdentity.get(identity)
    if(!unreadable&&id&&file&&!tracked.has(file.id)&&!chosen.has(file.id)){
      replacements.set(id,file.id)
      if(tracked.has(id))prefs.changes[id]={type:'moved',from:referenceName(id)}
    }
  }
  redirectReferences(replacements)
  for(const id of replacements.values())prefs.versions[id]=versionOf(get(id))
  if(replacements.size||changed)save()
  return replacements.size
}

function canLink(oldID,id){
  if(id===oldID)return true
  if(!available(id)||prefs.note[id]&&prefs.note[oldID])return false
  const includesBoth=list=>list.includes(oldID)&&list.includes(id)
  return !(chosen.has(oldID)&&chosen.has(id))&&!includesBoth(prefs.tray)&&!prefs.plans.some(p=>includesBoth(p.ids))
}
function resolveReference(oldID,id){
  const a=get(id)
  if(!a||!canLink(oldID,id)){toast('已引用此文件或两份文件都有备注，请选择其他文件');return}
  if(oldID!==id)redirectReferences(new Map([[oldID,id]]))
  conflicts.delete(oldID)
  if(chosen.has(id))chosen.set(id,a.identity)
  delete prefs.changes[id]
  prefs.versions[id]=versionOf(a)
  if(a.identity)prefs.references[id]=a.identity
  else delete prefs.references[id]
  save()
  exitDialog(el.repair)
  render()
  if(el.detail.open)refreshDetail()
  if(el.panel.open){
    if(panelKind==='missingStars'&&prefs.stars.every(available))closeTop()
    else showPanel(panelKind)
  }
  toast('已关联「'+a.name+'」')
}
function resolutionList(query=''){
  const id=el.repair.dataset.id, words=trim(query).split(/\s+/)
  const proposed=conflicts.get(id)?.id
  const list=[]
  for(const a of all){
    if(a.id===id||a.id===proposed||!words.every(w=>a.searchText.includes(w)||trim(shortPath(a)).includes(w)))continue
    if(canLink(id,a.id))list.push(a)
    if(list.length>40)break
  }
  const node=$('#candidates')
  node.innerHTML=list.slice(0,40).map(a=>`<button class="candidate" data-act="useFile" ${dataID(a.id)}>
    ${icon(a.folder?'folder':categoryOf(a),17)}<span><b>${esc(a.name)}</b><small>${esc(shortPath(a))}</small></span>${icon('right',15)}</button>`).join('')+
    (!list.length?'<p>没有可关联的文件。试试其他文件名或修改资料库范围。</p>':
      list.length>40?'<p>先列出 40 份文件，请输入项目或文件名缩小范围。</p>':'')
  node.scrollTop=0
}
function shortPath(a){
  const path=pathParts(a.path),base=pathParts(source).replace(/\/$/,'')+'/'
  return path.startsWith(base)?a.path.slice(base.length):displayPath(a.path)
}
function repairReference(id){
  const current=get(id), moved=conflicts.get(id)
  el.repair.dataset.id=id
  replaceBody(el.repair,`<div class="dialogTop"><h2>${current?'核对同名文件':'找回原件'}</h2>${mini('close','x','关闭 (Esc)')}</div>
    <div class="panelBody">
      <h3>${esc(referenceName(id))}</h3>
      <p>${current?'原路径下的文件已更换。':unreadable?'部分目录未能读取，请先检查权限或重试。':'原文件不在当前范围内。'}本库的收藏、备注和已存方案将跟随你的选择。</p>
      ${moved?`<div class="resolveOption"><span>${esc(shortPath(moved))}</span>${btn('useFile','check','使用已移动的原稿','primary small',dataID(moved.id)+(canLink(id,moved.id)?'':' disabled'))}</div>`:''}
      ${current?`<div class="resolveOption"><span>${esc(shortPath(current))}</span>${btn('useFile',null,'改用当前位置的文件','secondary small',dataID(id))}</div>`:''}
      ${moved&&current&&comparable([moved,current])?btn('compareConflict','compare','对比两份文件','plain link small'):''}
      <label for="findFile">在本库重新定位</label>
      <input id="findFile" type="search" placeholder="输入文件名或项目" autocomplete="off">
      <div id="candidates"></div>
    </div>`)
  resolutionList()
  if(!current)$('#findFile').focus()
}

function missingStarsBody(){
  const pending=prefs.stars.filter(id=>!available(id))
  const hint=unreadable?'部分目录未能读取。请先检查权限并重试。':'可以核对同名文件、重新定位原件或检查收录范围。'
  return `<p class="planHint">${hint}取消收藏会保留备注和其他引用。</p>`+pending.map(id=>{
    const conflict=conflicts.has(id)
    return `<div class="plan"><div><b title="${esc(referenceName(id))}">${esc(referenceName(id))}</b>
      <span>${conflict?'同名待核对':unreadable?'暂未读到':'范围外或待找回'}</span></div>
      ${btn('repair',null,conflict?'核对原件':'重新定位','plain link small',dataID(id))}
      ${mini('unstarMissing','heart','取消收藏「'+referenceName(id)+'」',dataID(id),'liked',true)}</div>`
  }).join('')
}
