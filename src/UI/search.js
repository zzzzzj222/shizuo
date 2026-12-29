'use strict'

const foundText=new Map()
const searchSources={
  documents:{label:'读取正文',eligible:a=>['md','markdown','txt','csv'].includes(a.ext)},
  ocr:{label:'识别文字',eligible:a=>a.ext==='pdf'||(a.kind==='image'&&a.ext!=='svg')}
}
const textBudget=8*1024*1024 // UTF-16 code units per source, per launch
let searchRun=0, terms=[]

function matches(a,words){
  const hit=supplement.hits.get(a.id)
  return words.every(t=>a.searchText.includes(t)||hit?.matched.includes(t)||
    (!conflicts.has(a.id)&&prefs.note[a.id]&&trim(prefs.note[a.id]).includes(t))||foundText.get(a.id)?.search.includes(t))
}
function highlighted(text,words,clip=false){
  if(!words.length||!text)return clip?'':esc(text)
  const lower=text.toLocaleLowerCase()
  const term=words.find(t=>lower.includes(t))
  if(!term)return clip?'':esc(text)
  const index=lower.indexOf(term), end=index+term.length
  const start=clip?Math.max(0,index-7):0, stop=clip?end+26:text.length
  return (start?'…':'')+esc(text.slice(start,index))+'<mark>'+esc(text.slice(index,end))+'</mark>'+
    esc(text.slice(end,stop))+(stop<text.length?'…':'')
}
function matchLine(a,title){
  if(!terms.length)return ''
  const name=trim(title), unseen=terms.filter(t=>!name.includes(t))
  if(!unseen.length)return ''
  const entry=foundText.get(a.id)||supplement.hits.get(a.id)
  const sources=[['文件',a.name],['备注',prefs.note[a.id]],['作品',firstTitle(a)],
    ['修改于',a.modifiedLabel+' '+a.modifiedDay],['创建于',a.createdLabel+' '+a.day],
    [entry?.kind==='documents'?'正文':a.ext==='pdf'?'PDF':'画面',entry?.text]]
  for(const [label,text] of sources){
    if(!text)continue
    const clip=highlighted(text.normalize('NFKC').replace(/\s+/g,' '),unseen,true)
    if(clip)return `<span class="matchLabel">${label}</span><span>${clip}</span>`
  }
  return ''
}
function updateReading(){
  const target=$('#ocrSlot')
  if(!target)return
  const entry=foundText.get(detailID)||supplement.hits.get(detailID)
  const text=prefs.ocr&&entry?.kind==='ocr'&&entry.text
  if(!text){target.replaceChildren();return}
  const markup=highlighted(text,terms)
  const show=markup.includes('<mark>')
  target.innerHTML=`<details class="ocr-note" ${show?'open':''}><summary>查看识别文字</summary><pre>${markup}</pre></details>`
  if(show)focusMatch(target.querySelector('pre'))
}
function focusMatch(view){
  const match=view?.querySelector('mark')
  if(!match)return
  const top=match.getBoundingClientRect().top-view.getBoundingClientRect().top
  if(top>view.clientHeight-30)view.scrollTop=top-view.clientHeight/3
}

let supplement={query:'',hits:new Map()}, moreToken=0
let readMode='active'
const readWaiters=new Set()
const inFlight=new Map()
function releaseReaders(){
  for(const resume of readWaiters)resume()
  readWaiters.clear()
}
function clearSupplement(){
  if(supplement.working&&readMode==='paused')readMode='active'
  moreToken++
  supplement={query:'',hits:new Map()}
  releaseReaders()
}
function cancelReads(){
  if(supplement.working){
    moreToken++
    supplement.working=false
    supplement.result='已取消补搜，保留已找到的结果'
    readMode='active'
  }else{
    searchRun++
    readMode='cancelled'
    for(const stage of Object.values(searchSources))stage.working=false
  }
  releaseReaders()
  stopLocalOcr()
  drawGrid()
  showSearchProgress()
}
function changeReading(mode){
  if(mode==='cancelled'){cancelReads();return}
  const restart=readMode==='cancelled'
  readMode=mode
  releaseReaders()
  if(restart)indexContent().catch(report)
  showSearchProgress()
}
function hasReadFailures(){return Object.values(searchSources).some(s=>s.failed)}
function incompleteSearch(){
  return readMode!=='active'||Object.values(searchSources).some(s=>s.working||s.limited||s.failed||s.skipped||s.cut)
}
function emptySearchTitle(){
  if(supplement.working)return readMode==='paused'?'已暂停补搜':'正在补搜剩余文件'
  return incompleteSearch()?'已检索的内容中没有匹配项':'没有找到匹配的作品'
}
function viewFiles(){
  return project?groups.get(project.root)||[]:current==='heart'?all.filter(starred):current==='recent'?prefs.recents.map(available).filter(Boolean):
    current==='all'?all:all.filter(a=>categoryOf(a)===current)
}
function emptySearchHint(){
  const scope=viewFiles()
  const messages=['已搜索文件名、作品名、日期和备注。']
  let eligible=false
  for(const [kind,stage] of Object.entries(searchSources)){
    let count=0,read=0
    for(const file of scope){
      if(!stage.eligible(file))continue
      count++
      if(foundText.has(file.id)||supplement.processed?.has(file.id))read++
    }
    if(!count)continue
    eligible=true
    const label=kind==='documents'?'文档正文':'图片和 PDF 文字'
    messages.push(label+(prefs[kind]?'已处理 '+read+' / '+count+' 份。':'搜索未开启。'))
  }
  if(!eligible)messages.push('当前范围没有可读取正文或文字的文件。支持 Markdown、TXT、CSV、图片和 PDF。')
  return messages.join('')
}
function readingSummary(stage){
  const count=stage.done+' / '+stage.total
  const extra=[]
  if(stage.failed)extra.push(stage.failed+' 项读取失败')
  if(stage.skipped)extra.push(stage.skipped+' 项无法识别或超限')
  if(stage.cut)extra.push(stage.cut+' 项只读了部分内容')
  if(stage.limited)extra.push('已达内存上限')
  const detail=extra.length?'，'+extra.join('，'):''
  if(stage.working||readMode==='cancelled'&&stage.done<stage.total)return stage.label+' '+count+detail
  if(stage.done<stage.total||extra.length)return count+' 项已处理'+detail
  return stage.total+' 项已处理'
}
function renderReading(node,text,buttons){
  if(!node)return
  node.hidden=!text
  if(!text){node.replaceChildren();delete node.dataset.controls;return}
  if(node.dataset.controls!==buttons){
    const focus=node.contains(document.activeElement)?document.activeElement.dataset.act:''
    node.innerHTML='<span></span>'+buttons
    node.dataset.controls=buttons
    if(focus)(node.querySelector('[data-act="'+focus+'"]')||node.querySelector('button'))?.focus({preventScroll:true})
  }
  if(node.firstChild.textContent!==text)node.firstChild.textContent=text
}
function showSearchProgress(){
  const gaps=[], progress=[]
  let more=false
  for(const [kind,stage] of Object.entries(searchSources)){
    const slot=$('#'+kind+'Status')
    if(slot)slot.textContent=prefs[kind]?readingSummary(stage):'关闭'
    if(!prefs[kind])continue
    if(stage.working)progress.push(stage.label+' '+stage.done+' / '+stage.total)
    if(stage.limited||stage.failed||stage.skipped||stage.cut){
      gaps.push((kind==='documents'?'正文 ':'图片与 PDF ')+readingSummary(stage))
    }
    more||=!!stage.limited
  }
  const bar=$('#coverage')
  const on=prefs.ocr||prefs.documents
  const active=!!progress.length||supplement.working||readMode==='cancelled'
  const hint=readMode==='paused'?'已暂停':readMode==='cancelled'?'已取消':''
  if($('#ocrProgress'))$('#ocrProgress').textContent=!active&&gaps.length&&!terms.length?'部分内容未检索':''
  $('.readBtn').classList.toggle('enabled',on)
  $('.readBtn').title=on?'文字搜索已开启，点击管理':'设置正文和画面文字搜索'
  el.q.placeholder=on?'搜索作品、备注或内容':'搜索作品、文件或备注'
  el.q.setAttribute('aria-label',el.q.placeholder)
  bar.classList.toggle('reading',active)
  let text='',buttons=''
  if(active){
    if(supplement.working)progress.push('补搜 '+supplement.done+' / '+supplement.total)
    text=[hint,...progress].filter(Boolean).join(' · ')
    if(readMode==='cancelled')text='已取消读取，保留本次已读取的结果'
    buttons=(hint?btn('resumeReads',null,readMode==='cancelled'?'继续读取':'继续','plain link small'):
      btn('pauseReads',null,'暂停','plain link small'))+
      (readMode!=='cancelled'?btn('cancelReads',null,supplement.working?'取消补搜':'取消读取','plain small'):'')
  }else if(terms.length&&gaps.length){
    text=gaps.join(' · ')+(supplement.result?'。'+supplement.result:'')
    const retry=hasReadFailures()||supplement.failed?.length
    buttons=(more?btn('searchMore','search',project?'补搜本组':'补搜当前范围','plain link small'):'')+
      (retry?btn('retryRead','refresh','重试失败项','plain link small'):'')
  }
  renderReading(bar,text,buttons)
  renderReading($('#settingsReading'),active?text:'',buttons)
  if(terms.length&&!displays.length&&!error&&$('#grid .empty h3')){
    $('#grid .empty h3').textContent=emptySearchTitle()
    $('#grid .empty p').textContent=emptySearchHint()
  }
}
async function readForSearch(a){
  try{
    const response=await api('read',{id:a.id})
    const result=typeof response==='string'?{text:response,status:response?'ok':'empty'}:response
    if(typeof result?.text==='string'){
      if(!onWindows||a.kind!=='image')return result
      // Both Windows recognizers may insert a word boundary between each
      // Chinese character. Keep Latin spacing and original line boundaries.
      const text=result.text.replace(/(\p{Script=Han})[ \t\u00A0\u3000]+(?=\p{Script=Han})/gu,'$1')
      return {...result,text}
    }
  }catch{}
  return {text:'',status:'failed'}
}
function countRead(stage,status){
  if(status==='unsupported')stage.skipped++
  if(status==='cut')stage.cut++
}
// One read per source at a time, even if the user changes scope, cancels or
// starts a new pass before an older native read finishes.
async function readSlot(kind,file,current){
  while(current()){
    if(readMode==='paused'){await new Promise(resolve=>readWaiters.add(resolve));continue}
    const busy=inFlight.get(kind)
    if(busy){await busy;continue}
    const job=readForSearch(file)
    inFlight.set(kind,job)
    try{return await job}finally{inFlight.delete(kind)}
  }
}
function readQueue(files){
  const pending=new Map(files.map(a=>[a.id,a]))
  return {pending,remaining:pending.values()}
}
function nextFile(work){
  const pending=work.pending
  if(!pending.size)return
  const take=a=>{pending.delete(a.id);return a}
  if(el.detail.open&&pending.has(detailID))return take(pending.get(detailID))
  // Check only visible covers; avoid sorting a large collection per read.
  if(gridWindow.count&&gridWindow.pitch){
    const first=gridWindow.topIndex()
    const end=first+(1+Math.ceil(el.scroll.clientHeight/gridWindow.pitch))*gridWindow.cols
    for(let i=first;i<end&&i<displays.length;i++){
      const file=displays[i].a
      if(pending.has(file.id))return take(pending.get(file.id))
    }
  }
  // Rebuild the priority list only on a scope or query change. With a
  // multi-word query a partial file-name match is a useful first candidate.
  const scope=project||current, query=terms.join(' ')
  const members=current==='heart'?starIDs:current==='recent'?prefs.recents:null
  if(work.scope!==scope||work.query!==query||work.members!==members){
    Object.assign(work,{scope,query,members})
    const local=scope==='all'?[]:viewFiles().filter(a=>pending.has(a.id))
    const candidates=scope==='all'?pending.values():local
    const near=terms.length>1?Array.from(candidates).filter(a=>terms.some(word=>a.searchText.includes(word))):[]
    work.priority=[...near,...local].values()
  }
  for(const file of work.priority)if(pending.has(file.id))return take(file)
  const next=work.remaining.next().value
  if(next)return take(next)
}
function sameContent(a,b){
  return !!a&&!!b&&a.identity===b.identity&&a.modified===b.modified&&a.bytes===b.bytes&&a.ext===b.ext&&a.kind===b.kind
}
function sourceOf(a){
  if(prefs.documents&&searchSources.documents.eligible(a))return 'documents'
  if(prefs.ocr&&searchSources.ocr.eligible(a))return 'ocr'
}
// Preserve a query across an inventory refresh, never across source changes or opt-out.
function refreshSupplement(previous){
  const valid=id=>sameContent(get(id),previous.get(id))&&sourceOf(get(id))
  const affected=a=>sourceOf(a)&&!valid(a.id)
  if(!all.some(affected)&&!Array.from(previous.values()).some(affected))return false
  moreToken++
  releaseReaders()
  for(const id of supplement.processed){
    if(!valid(id)){
      supplement.processed.delete(id)
      supplement.hits.delete(id)
    }
  }
  supplement.failed=supplement.failed?.filter(a=>valid(a.id))
  supplement.working=false
  supplement.checked=supplement.partial=supplement.skipped=0
  supplement.result='文件有变化，保留 '+supplement.hits.size+' 项补搜结果'
  return true
}
async function indexContent(previous=lookup){
  if(previous!==lookup&&supplement.query&&supplement.query===trim(el.q.value)){
    if(!refreshSupplement(previous))return
  }else clearSupplement()
  const token=++searchRun
  const current=()=>token===searchRun
  for(const [id,entry] of foundText){
    const a=get(id), prior=previous.get(id)
    if(!prefs[entry.kind]||!sameContent(a,prior))foundText.delete(id)
  }
  const jobs=[]
  let dirty=false, lastDraw=performance.now()
  async function process(kind,stage,files){
    // Let the grid display metadata and accept a query before prioritizing reads.
    await Promise.resolve()
    const work=readQueue(files)
    while(current()&&work.pending.size){
      if(readMode==='paused'){await new Promise(resolve=>readWaiters.add(resolve));continue}
      if(stage.used>=textBudget){stage.limited=true;break}
      const a=nextFile(work)
      if(!a)break
      const data=await readSlot(kind,a,current)
      if(!current()||!data)return
      const {text,status}=data
      if(status==='failed')stage.failed++
      else{
        if(stage.used+text.length>textBudget){stage.limited=true;break}
        stage.used+=text.length
        stage.done++
        countRead(stage,status)
        foundText.set(a.id,{kind,text,search:trim(text),status})
        supplement.hits.delete(a.id)
        if(a.id===detailID)updateReading()
        if(terms.length&&text&&matches(a,terms))dirty=true
      }
      if(performance.now()-lastDraw>150||readMode==='paused'){
        if(dirty)drawGrid()
        else showSearchProgress()
        lastDraw=performance.now()
        dirty=false
      }
    }
    if(!current())return
    stage.working=false
    if(readMode==='paused'&&!Object.values(searchSources).some(s=>s.working))readMode='active'
    if(dirty){drawGrid();dirty=false}
    showSearchProgress()
  }
  for(const [kind,stage] of Object.entries(searchSources)){
    const list=prefs[kind]?all.filter(stage.eligible):[]
    const todo=list.filter(a=>!foundText.has(a.id))
    const working=!!todo.length&&readMode!=='cancelled'
    Object.assign(stage,{total:list.length,done:list.length-todo.length,used:0,failed:0,cut:0,skipped:0,limited:false,working})
    for(const a of list){
      const cached=foundText.get(a.id)
      if(cached){stage.used+=cached.text.length;countRead(stage,cached.status)}
    }
    if(working)jobs.push(process(kind,stage,todo))
  }
  if(!jobs.length&&readMode==='paused')readMode='active'
  updateReading()
  showSearchProgress()
  await Promise.all(jobs)
}

// A one-query pass over the unindexed part of the current view. Keep only
// matching IDs and a short excerpt. Changing the query/library drops both.
async function searchRemaining(retry=false){
  if(!terms.length||supplement.working||readMode!=='active')return
  if(!retry)clearSupplement()
  const token=moreToken, words=[...terms]
  const work=readQueue((retry?supplement.failed:viewFiles()).filter(a=>!foundText.has(a.id)&&sourceOf(a)))
  supplement.processed??=new Set()
  Object.assign(supplement,{query:trim(el.q.value),working:true,total:work.pending.size,done:0})
  const current=()=>token===moreToken
  showSearchProgress()
  const failed=[]
  let {checked=0,partial=0,skipped=0}=supplement
  let lastDraw=performance.now()
  while(current()&&work.pending.size){
    if(readMode==='paused'){await new Promise(resolve=>readWaiters.add(resolve));continue}
    const a=nextFile(work)
    if(!a)break
    const kind=sourceOf(a)
    const data=await readSlot(kind,a,current)
    if(!current()||!data)return
    if(trim(el.q.value)!==supplement.query){clearSupplement();showSearchProgress();return}
    const {text,status}=data
    supplement.done++
    if(performance.now()-lastDraw>150){showSearchProgress();lastDraw=performance.now()}
    if(status==='failed'){failed.push(a);continue}
    supplement.processed.add(a.id)
    if(status==='unsupported'){skipped++;continue}
    if(status==='cut')partial++
    checked++
    const lower=trim(text)
    const needed=words.filter(t=>!a.searchText.includes(t)&&!(!conflicts.has(a.id)&&trim(prefs.note[a.id]||'').includes(t)))
    if(needed.length&&needed.every(t=>lower.includes(t))){
      const index=lower.indexOf(needed[0])
      const excerpt=text.slice(Math.max(0,index-18),index+needed[0].length+46)
      supplement.hits.set(a.id,{kind,text:excerpt,matched:words.filter(t=>lower.includes(t))})
    }
  }
  if(!current())return
  Object.assign(supplement,{working:false,checked,failed,partial,skipped})
  supplement.result='本次补搜 '+checked+' 项，新增 '+supplement.hits.size+' 项'+
    (failed.length?'，读取失败 '+failed.length+' 项':'')+(skipped?'，无法识别 '+skipped+' 项':'')+(partial?'，部分读取 '+partial+' 项':'')
  readMode='active'
  drawGrid()
}
