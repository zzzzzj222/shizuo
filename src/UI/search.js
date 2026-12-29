'use strict'

const foundText=new Map()
const searchSources={
  documents:{label:'读取正文',eligible:a=>['md','markdown','txt','csv'].includes(a.ext)},
  ocr:{label:'识别文字',eligible:a=>a.ext==='pdf'||(a.kind==='image'&&a.ext!=='svg')}
}
const textBudget=8*1024*1024 // UTF-16 code units per source, per launch
let searchRun=0, terms=[]

function matches(a,words){
  return words.every(t=>a.searchText.includes(t)||
    (prefs.note[a.id]&&trim(prefs.note[a.id]).includes(t))||foundText.get(a.id)?.search.includes(t))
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
  const entry=foundText.get(a.id)
  const sources=[['文件',a.name],['备注',prefs.note[a.id]],['作品',firstTitle(a)],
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
  const entry=foundText.get(detailID)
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
function showSearchProgress(){
  let progress=''
  for(const [kind,stage] of Object.entries(searchSources)){
    const count=stage.done+' / '+stage.total
    const working=prefs[kind]&&stage.done<stage.total&&!stage.limited
    if(!progress&&working)progress=stage.label+' '+count
    const slot=$('#'+kind+'Status')
    if(slot)slot.textContent=!prefs[kind]?'关闭':stage.limited?count+' 项已处理，已达内存上限':
      working?stage.label+' '+count:stage.total+' 项已处理'
  }
  if($('#ocrProgress'))$('#ocrProgress').textContent=progress
  const on=prefs.ocr||prefs.documents
  $('.readBtn').classList.toggle('enabled',on)
  $('.readBtn').title=on?'文字搜索已开启，点击管理':'设置正文和画面文字搜索'
  el.q.placeholder=on?'搜索作品、备注或内容':'搜索作品、文件或备注'
  el.q.setAttribute('aria-label',el.q.placeholder)
}
async function indexContent(previous=lookup){
  const token=++searchRun
  for(const [id,entry] of foundText){
    const a=get(id), prior=previous.get(id)
    if(!prefs[entry.kind]||!a||!prior||prior.modified!==a.modified||prior.bytes!==a.bytes||prior.identity!==a.identity)foundText.delete(id)
  }
  for(const [kind,stage] of Object.entries(searchSources)){
    const list=prefs[kind]?all.filter(stage.eligible):[]
    stage.todo=list.filter(a=>!foundText.has(a.id))
    stage.total=list.length
    stage.done=list.length-stage.todo.length
    stage.used=list.reduce((n,a)=>n+(foundText.get(a.id)?.text.length||0),0)
    stage.limited=false
  }
  updateReading()
  showSearchProgress()
  let dirty=false, lastDraw=performance.now()
  for(const [kind,stage] of Object.entries(searchSources)){
    for(const a of stage.todo){
      if(stage.used>=textBudget){stage.limited=true;break}
      let text=''
      try{ text=await api('read',{id:a.id}) }catch{}
      if(token!==searchRun)return
      if(typeof text!=='string')text=''
      if(stage.used+text.length>textBudget){stage.limited=true;break}
      stage.used+=text.length
      stage.done++
      foundText.set(a.id,{kind,text,search:trim(text)})
      if(a.id===detailID)updateReading()
      showSearchProgress()
      if(terms.length&&text&&matches(a,terms))dirty=true
      if(dirty&&performance.now()-lastDraw>180){
        drawGrid()
        lastDraw=performance.now()
        dirty=false
      }
    }
    stage.todo=[]
  }
  if(dirty)drawGrid()
  showSearchProgress()
}
