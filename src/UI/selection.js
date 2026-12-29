'use strict'

// A project is a temporary file view. Return to the original filter and position.
let project=null, choosing=false, selectionOrigin=null, rangeStart=''
const chosen=new Set()
const groupedView=()=>current==='all'&&prefs.group&&!project&&!choosing
const chosenFiles=()=>Array.from(chosen,get).filter(Boolean)
const comparable=files=>files.length===2&&files.every(a=>visual(a)||a.ext==='pdf')

// The macOS Edit menu can consume a shortcut before WKWebView gets keydown.
window.editSelection=key=>{
  if(el.detail.open||el.panel.open||el.compare.open||document.activeElement.matches('input,textarea,select'))return false
  if(key==='a'&&displays.length){pickAll();return true}
  if(key==='c'&&chosen.size){act('copyChosen').catch(report);return true}
  return false
}

function origin(){
  return {query:el.q.value,position:el.scroll.scrollTop,index:gridWindow.topIndex(),layout:prefs.layout}
}
function restoreView(back){
  if(!back){render();return}
  clearTimeout(queuedSearch)
  el.q.value=back.query
  render(true)
  if(back.layout===prefs.layout){
    gridWindow.paint(back.position)
    el.scroll.scrollTop=back.position
  }else gridWindow.jump(back.index)
}
function viewProject(a){
  while(el.panel.open||el.detail.open)closeTop()
  clearTimeout(queuedSearch)
  project={...origin(),root:a.root,heading:firstTitle(a)}
  resetSelection()
  el.q.value=''
  selected=a.id
  render(true)
  gridWindow.reveal(displays.findIndex(d=>d.a.id===a.id),true)
}
function leaveProject(){
  const back=project
  project=null
  resetSelection()
  restoreView(back)
}
function resetSelection(){
  choosing=false
  chosen.clear()
  selectionOrigin=null
  rangeStart=''
}
function startSelection(){
  if(choosing)return
  const grouped=groupedView()
  selectionOrigin=grouped?origin():null
  choosing=true
  if(grouped)drawNav()
  drawGrid(grouped)
}
function finishSelection(){
  const back=selectionOrigin
  resetSelection()
  restoreView(back)
}
function pickFile(id,extend=false){
  if(!get(id))return
  const anchor=rangeStart||selected
  startSelection()
  const start=extend?displays.findIndex(d=>d.a.id===anchor):-1
  const end=displays.findIndex(d=>d.a.id===id)
  if(end<0)return
  if(start>=0){
    const step=end<start?-1:1
    for(let i=start;i!==end+step;i+=step)chosen.add(displays[i].a.id)
    rangeStart=anchor
  }else{
    if(chosen.has(id))chosen.delete(id)
    else chosen.add(id)
    rangeStart=id
  }
  selected=id
  gridWindow.reveal(end)?.querySelector('.hit').focus({preventScroll:true})
  updateChecks()
}
function pickAll(clear=false){
  startSelection()
  if(clear)chosen.clear()
  else for(const d of displays)chosen.add(d.a.id)
  rangeStart=''
  updateChecks()
}
function updateChecks(){
  for(const hit of el.grid.querySelectorAll('.hit')){
    hit.setAttribute('aria-pressed',String(chosen.has(hit.dataset.id)))
    hit.closest('article').classList.toggle('selected',selected===hit.dataset.id)
  }
  drawBatch()
}
function drawBatch(){
  const bar=$('#batch')
  bar.hidden=!choosing
  if(!choosing){bar.replaceChildren();return}
  const visible=displays.reduce((n,d)=>n+Number(chosen.has(d.a.id)),0)
  const hidden=chosen.size-visible
  const unselect=chosen.size && visible===displays.length
  const disabled=chosen.size?'':'disabled'
  const focus=bar.contains(document.activeElement)?document.activeElement.dataset.act:''
  bar.innerHTML=`<div class="selectionCount" role="status">已选 ${chosen.size} 项${hidden?`<small>含 ${hidden} 项未显示</small>`:''}</div>
    ${btn(unselect?'unselect':'selectAll',null,unselect?'清除选择':'全选','plain link small',!unselect&&!displays.length?'disabled':'')}
    <span class="stretch"></span>
    ${chosen.size===2&&comparable(chosenFiles())?btn('compareChosen','compare','对比画面','plain link'):''}
    ${btn('copyChosen','copy','复制文件','secondary',disabled)}
    ${btn('addChosen','plus','加入续作台','primary',disabled)}`
  if(focus)(bar.querySelector(`[data-act="${focus}"]`)||bar.querySelector('button')).focus({preventScroll:true})
}
async function addChosen(){
  const added=chosenFiles().filter(a=>!marked(a))
  const previous=prefs.tray
  prefs.tray=previous.concat(added.map(a=>a.id))
  indexPrefs()
  try{
    await persist()
  }catch(error){
    prefs.tray=previous
    indexPrefs()
    rememberReferences()
    report(error)
    return
  }
  if(added.length)trayUndo=null
  finishSelection()
  toast(added.length?'已加入 '+added.length+' 项 · ⌘J 查看':'所选文件已在续作台')
}
