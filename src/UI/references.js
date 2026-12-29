'use strict'

function referencedIDs(){
  return new Set([...prefs.stars,...prefs.recents,...prefs.tray,...Object.keys(prefs.note),
    ...Object.values(prefs.covers),...prefs.plans.flatMap(plan=>plan.ids)])
}

// Only keep identity hints for references the user actually keeps. Never store
// a transcript, file contents or a list of all filenames in preferences.
function rememberReferences(){
  const next={}
  for(const id of referencedIDs()){
    const identity=get(id)?get(id).identity:prefs.references[id]
    if(identity)next[id]=identity
  }
  prefs.references=next
}
function persist(){
  rememberReferences()
  const data=JSON.stringify(prefs)
  if(data.length>=650000 && new TextEncoder().encode(data).length>=2000000){
    return Promise.reject(new Error('本地记录已满，请减少参考文件或移除不再使用的方案'))
  }
  return api('save',{data})
}
function save(){persist().catch(report)}

function reconcileReferences(previous){
  const tracked=referencedIDs()
  const original=prefs.references
  const byIdentity=new Map(), absent=new Map(), replacements=new Map()
  function unique(map,key,value){
    if(key)map.set(key,map.has(key)?null:value)
  }
  for(const a of all)unique(byIdentity,a.identity,a)
  for(const id of new Set([...tracked,...chosen,...(trayUndo?.ids||[])])){
    if(!get(id))unique(absent,original[id]||previous.get(id)?.identity,id)
  }
  for(const [key,id] of absent){
    const file=byIdentity.get(key)
    if(id&&file&&!tracked.has(file.id))replacements.set(id,file.id)
  }
  const replace=id=>replacements.get(id)||id
  if(replacements.size){
    for(const key of ['stars','recents','tray'])prefs[key]=prefs[key].map(replace)
    for(const plan of prefs.plans)plan.ids=plan.ids.map(replace)
    if(trayUndo)trayUndo.ids=trayUndo.ids.map(replace)
    for(const [oldID,newID] of replacements){
      if(prefs.note[oldID]){
        prefs.note[newID]=prefs.note[oldID]
        delete prefs.note[oldID]
      }
    }
    for(const [root,id] of Object.entries(prefs.covers)){
      if(!replacements.has(id))continue
      const file=get(replace(id))
      delete prefs.covers[root]
      if(!prefs.covers[file.root])prefs.covers[file.root]=file.id
    }
    const nextChosen=Array.from(chosen,replace)
    chosen.clear()
    for(const id of nextChosen)chosen.add(id)
    detailID=replace(detailID)
    detailSet=detailSet.map(replace)
    selected=replace(selected)
    rangeStart=replace(rangeStart)
    indexPrefs()
  }
  if(replacements.size||Array.from(tracked).some(id=>get(id)&&get(id).identity!==original[id]))save()
  return replacements.size
}
