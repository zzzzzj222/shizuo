'use strict'

// A project is a temporary file view. Return to the original filter and position.
let project=null, choosing=false, selectionOrigin=null, rangeStart=''
// Preserve the original identity across scans, even while a path is missing.
const chosen=new Map()
const chosenIDs=()=>Array.from(chosen.keys())
function choose(id){
  if(!chosen.has(id))chosen.set(id,get(id)?.identity)
}
const groupedView=()=>current==='all'&&prefs.group&&!project&&!choosing
const chosenFiles=()=>Array.from(chosen.keys(),get).filter(Boolean)
const comparable=files=>files.length===2&&files.every(a=>visual(a)||a.ext==='pdf')

// The macOS Edit menu can consume a shortcut before WKWebView gets keydown.
window.editSelection=key=>{
  if(el.peek.open||el.detail.open||el.panel.open||el.repair.open||el.compare.open||document.activeElement.matches('input,textarea,select'))return false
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
    for(let i=start;i!==end+step;i+=step)choose(displays[i].a.id)
    rangeStart=anchor
  }else{
    if(chosen.has(id))chosen.delete(id)
    else choose(id)
    rangeStart=id
  }
  selected=id
  gridWindow.reveal(end)?.querySelector('.hit').focus({preventScroll:true})
  updateChecks()
}
function pickAll(clear=false){
  startSelection()
  if(clear)chosen.clear()
  else for(const d of displays)choose(d.a.id)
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
  const missing=chosenIDs().filter(id=>!get(id)).length
  const disabled=chosen.size&&!missing?'':'disabled'
  const focus=bar.contains(document.activeElement)?document.activeElement.dataset.act:''
  bar.innerHTML=`<div class="selectionCount" role="status">已选 ${chosen.size} 项${hidden?`<small>含 ${hidden} 项未显示</small>`:''}</div>
    ${missing?btn('dropMissing',null,'移除 '+missing+' 个缺件','plain link small'):btn(unselect?'unselect':'selectAll',null,unselect?'清除选择':'全选','plain link small',!unselect&&!displays.length?'disabled':'')}
    <span class="stretch"></span>
    ${chosen.size===2&&comparable(chosenFiles())?btn('compareChosen','compare','对比画面','plain link'):''}
    ${btn('copyChosen','copy','复制文件','secondary',disabled)}
    ${btn('addChosen','plus','加入续作台','primary',disabled)}`
  if(focus)(bar.querySelector(`[data-act="${focus}"]`)||bar.querySelector('button')).focus({preventScroll:true})
}
async function addChosen(){
  if(chosenIDs().some(id=>!get(id))){toast('请先移除缺件');return}
  const problem=chosenIDs().find(id=>conflicts.has(id))
  if(problem){repairReference(problem);return}
  const added=chosenFiles().filter(a=>!marked(a))
  const previous=prefs.tray, order=prefs.previousOrder, title=prefs.planTitle
  const next=previous.concat(added.map(a=>a.id))
  prefs.previousOrder=captureOrder(next)
  prefs.tray=next
  if(added.length)prefs.planTitle=''
  indexPrefs()
  try{
    await persist()
  }catch(error){
    prefs.tray=previous
    prefs.previousOrder=order
    prefs.planTitle=title
    indexPrefs()
    rememberReferences()
    report(error)
    return
  }
  if(added.length)trayUndo=null
  finishSelection()
  toast(added.length?'已加入 '+added.length+' 项 · '+shortcut('J')+' 查看':'所选文件已在续作台')
}
