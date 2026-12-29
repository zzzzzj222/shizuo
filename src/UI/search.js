'use strict'

const foundText=new Map()
const searchSources={
  documents:{label:'读取正文',eligible:a=>['md','markdown','txt','csv'].includes(a.ext)},
  ocr:{label:'识别文字',eligible:a=>a.ext==='pdf'||(a.kind==='image'&&a.ext!=='svg')}
}
const textBudget=8*1024*1024 // UTF-16 code units per source, per launch
let searchRun=0, terms=[]

function matches(a,words){
  return supplement.hits.has(a.id)||words.every(t=>a.searchText.includes(t)||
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
function clearSupplement(){
  moreToken++
  supplement={query:'',hits:new Map()}
}
function hasReadFailures(){return Object.values(searchSources).some(s=>s.failed)}
function incompleteSearch(){
  return Object.values(searchSources).some(s=>s.working||s.limited||s.failed||s.skipped||s.cut)
}
function emptySearchTitle(){
  if(supplement.working)return '正在补搜剩余文件'
  return incompleteSearch()?'已检索的内容中没有匹配项':'没有找到匹配的作品'
}
function emptySearchHint(){
  return incompleteSearch()?'部分内容未纳入索引。也可以用文件名或项目名查找。':'试试文件名、作品主题，或缩短搜索词。'
}
function readingSummary(stage){
  const count=stage.done+' / '+stage.total
  const extra=[]
  if(stage.failed)extra.push(stage.failed+' 项读取失败')
  if(stage.skipped)extra.push(stage.skipped+' 项无法识别或超限')
  if(stage.cut)extra.push(stage.cut+' 项只读了部分内容')
  if(stage.limited)extra.push('已达内存上限')
  if(stage.working)return stage.label+' '+count
  return extra.length?count+' 项已处理，'+extra.join('，'):stage.total+' 项已处理'
}
function showSearchProgress(){
  let progress='',more=false,working=false
  const gaps=[]
  for(const [kind,stage] of Object.entries(searchSources)){
    const slot=$('#'+kind+'Status')
    if(slot)slot.textContent=prefs[kind]?readingSummary(stage):'关闭'
    if(!prefs[kind])continue
    if(stage.working){
      working=true
      progress||=stage.label+' '+stage.done+' / '+stage.total
    }
    if(stage.limited||stage.failed||stage.skipped||stage.cut){
      gaps.push((kind==='documents'?'正文 ':'图片与 PDF ')+readingSummary(stage))
    }
    more||=!!stage.limited
  }
  const bar=$('#coverage')
  if(!working&&gaps.length&&!terms.length)progress='部分内容未检索'
  if($('#ocrProgress'))$('#ocrProgress').textContent=progress
  const on=prefs.ocr||prefs.documents
  $('.readBtn').classList.toggle('enabled',on)
  $('.readBtn').title=on?'文字搜索已开启，点击管理':'设置正文和画面文字搜索'
  el.q.placeholder=on?'搜索作品、备注或内容':'搜索作品、文件或备注'
  el.q.setAttribute('aria-label',el.q.placeholder)
  bar.hidden=!(terms.length&&gaps.length)
  if(!bar.hidden){
    const note=supplement.working?'正在补搜当前范围…':supplement.result
    const text=gaps.join(' · ')+(note?'。'+note:'')
    const controls=!working&&!supplement.working
    const retry=hasReadFailures()||supplement.failed?.length
    const label=controls&&more?btn('searchMore','search',project?'补搜本组':'补搜当前范围','plain link small'):''
    const html=`<span>${esc(text)}</span>${label}${controls&&retry?btn('retryRead','refresh','重试失败项','plain link small'):''}`
    if(bar.innerHTML!==html)bar.innerHTML=html
  }else bar.replaceChildren()
  if(terms.length&&!displays.length&&!error&&$('.empty h3')&&$('#grid .empty h3')){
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
async function indexContent(previous=lookup){
  const token=++searchRun
  clearSupplement()
  for(const [id,entry] of foundText){
    const a=get(id), prior=previous.get(id)
    if(!prefs[entry.kind]||!a||!prior||prior.modified!==a.modified||prior.bytes!==a.bytes||prior.identity!==a.identity)foundText.delete(id)
  }
  for(const [kind,stage] of Object.entries(searchSources)){
    const list=prefs[kind]?all.filter(stage.eligible):[]
    const todo=list.filter(a=>!foundText.has(a.id))
    Object.assign(stage,{todo,total:list.length,done:list.length-todo.length,used:0,failed:0,cut:0,skipped:0,limited:false,working:!!todo.length})
    for(const a of list){
      const cached=foundText.get(a.id)
      if(cached){stage.used+=cached.text.length;countRead(stage,cached.status)}
    }
  }
  updateReading()
  showSearchProgress()
  let dirty=false, lastDraw=performance.now()
  for(const [kind,stage] of Object.entries(searchSources)){
    for(const a of stage.todo){
      if(stage.used>=textBudget){stage.limited=true;break}
      const {text,status}=await readForSearch(a)
      if(token!==searchRun)return
      if(status==='failed'){stage.failed++;continue}
      if(stage.used+text.length>textBudget){stage.limited=true;break}
      stage.used+=text.length
      stage.done++
      countRead(stage,status)
      foundText.set(a.id,{kind,text,search:trim(text),status})
      if(a.id===detailID)updateReading()
      if(terms.length&&text&&matches(a,terms))dirty=true
      if(performance.now()-lastDraw>150){
        showSearchProgress()
        if(dirty)drawGrid()
        lastDraw=performance.now()
        dirty=false
      }
    }
    stage.todo=[]
    stage.working=false
  }
  if(dirty)drawGrid()
  showSearchProgress()
}

// A one-query pass over the unindexed part of the current view. Keep only
// matching IDs and a short excerpt. Changing the query/library drops both.
async function searchRemaining(retry=false){
  if(!terms.length||supplement.working)return
  if(!retry)clearSupplement()
  const token=moreToken, words=[...terms]
  const scope=retry?supplement.failed:project?groups.get(project.root)||[]:current==='all'?all:
    current==='heart'?all.filter(starred):current==='recent'?prefs.recents.map(available).filter(Boolean):
    all.filter(a=>categoryOf(a)===current)
  supplement.query=trim(el.q.value)
  supplement.working=true
  showSearchProgress()
  const failed=[]
  let {checked=0,partial=0,skipped=0}=supplement
  for(const a of scope){
    if(foundText.has(a.id))continue
    const kind=Object.keys(searchSources).find(k=>prefs[k]&&searchSources[k].eligible(a))
    if(!kind)continue
    const {text,status}=await readForSearch(a)
    if(token!==moreToken||trim(el.q.value)!==supplement.query)return
    if(status==='failed'){failed.push(a);continue}
    if(status==='unsupported'){skipped++;continue}
    if(status==='cut')partial++
    checked++
    const lower=trim(text)
    const needed=words.filter(t=>!a.searchText.includes(t)&&!(!conflicts.has(a.id)&&trim(prefs.note[a.id]||'').includes(t)))
    if(needed.length&&needed.every(t=>lower.includes(t))){
      const index=lower.indexOf(needed[0])
      const excerpt=text.slice(Math.max(0,index-18),index+needed[0].length+46)
      supplement.hits.set(a.id,{kind,text:excerpt})
    }
  }
  Object.assign(supplement,{working:false,checked,failed,partial,skipped})
  supplement.result='本次补搜 '+checked+' 项，新增 '+supplement.hits.size+' 项'+
    (failed.length?'，读取失败 '+failed.length+' 项':'')+(skipped?'，无法识别 '+skipped+' 项':'')+(partial?'，部分读取 '+partial+' 项':'')
  drawGrid()
}
