'use strict'
const assert=require('node:assert/strict')
const {newBrowser,fakePage,files,ids}=require('./fixture.cjs')
const engine=process.argv[2]||'webkit'
const [A,B,C]=files.slice(0,3).map((a,i)=>({...a,identity:ids(100+i)}))
const instruction='保留第 1 份的构图，只参考第 2 份的配色。'
const plan={title:'晓风',ids:[A.id,B.id],draft:instruction}
const entries=items=>Object.fromEntries(items.map(a=>[a.id,a.identity]))
const core={stars:[A.id],note:{[A.id]:'原件专属'},tray:[A.id,B.id],references:entries([A,B]),draft:instruction,plans:[plan]}
const tests=[]
function test(title,setup,fn){tests.push({title,setup,fn})}

test('missing plan slots, manual relink, guarded order changes and clear', {files:[B,C],prefs:{plans:[plan]}},async({p,key,act,loc,sent,state})=>{
  await key('Meta+j')
  await act('plans')
  await act('loadPlan')
  assert.equal(await loc('.pick').count(),2)
  assert.equal(await loc('.pick .sequence').nth(1).textContent(),'2')
  assert.equal(await loc('.pickTitle b').nth(1).textContent(),B.name)
  assert(await loc('[data-act=prompt]').isDisabled())
  await loc('summary').click()
  await p.waitForFunction(()=>document.querySelector('#prompt')?.textContent)
  assert.match(await loc('#prompt').textContent(),/1\. \[待核对\][\s\S]*2\. .*B-旧稿/)
  await p.evaluate(()=>act('prompt'))
  assert.equal(sent('text'),undefined)
  await loc('.pick button[data-act=repair]').last().click()
  await loc('#findFile').fill('说明')
  await loc('#repair [data-act=useFile]').click()
  assert.equal(await loc('.pickTitle').first().getAttribute('data-id'),C.id)
  await act('prompt')
  assert.deepEqual(sent('text').ids,[C.id,B.id])
  await loc('.pick [data-act=moveDown]').first().click()
  assert(await loc('[data-act=prompt]').isDisabled())
  assert.match(await loc('.orderDiff').textContent(),/1 → 2/)
  await act('acceptOrder')
  await act('prompt')
  assert.deepEqual(sent('text').ids,[B.id,C.id])
  await act('clearTray')
  assert.equal(JSON.parse(state.prefs).draft,'')
  await act('undoTray')
  assert.equal(await loc('#draft').inputValue(),instruction)
  await act('clearTray')
  await key('Escape')
  await loc('.hit').first().click()
  await loc('#detail [data-act=mark]').click()
  await key('Meta+j')
  await act('prompt')
  assert(!sent('text').text.includes(instruction))
})

test('occupied path, compare before relinking and keep annotations on original', {files:[A,B],prefs:core},async({p,key,act,loc,sent,state,refresh})=>{
  const moved={...A,id:ids(31),name:'原稿.png',path:A.path.replace(A.name,'原稿.png')}
  const other={...A,identity:ids(32),bytes:33}
  state.files=[other,moved,B]
  await refresh()
  assert.equal(await p.evaluate(()=>starred(all[0])),false)
  assert.equal(await p.evaluate(()=>!!available(prefs.tray[0])),false)
  await p.reload()
  await loc('.hit').first().waitFor()
  await key('Meta+j')
  assert(await loc('[data-act=prompt]').isDisabled())
  await loc('.pick [data-act=repair]').last().click()
  await act('compareConflict')
  await loc('#wipe').waitFor()
  await key('Escape')
  await loc('#repair [data-act=useFile][data-id="'+moved.id+'"]').first().click()
  await act('prompt')
  assert.match(sent('text').text,/原稿.png/)
  assert.match(sent('text').text,/原件专属/)
  assert(!sent('text').text.includes(other.path))
  const prefs=JSON.parse(state.prefs)
  assert.deepEqual(prefs.stars,[moved.id])
  assert.equal(prefs.note[A.id],undefined)
  assert.deepEqual(prefs.plans[0].ids,[moved.id,B.id])
})

test('per-library drafts, explicit carry-over, isolated reading options and undo', {files:[A,B],prefs:{...core,documents:true,ocr:true}},async({p,state,key,act,loc,seen,sent})=>{
  const source=state.location, path='/Users/fixture/Documents/乙项目'
  const next={...files[13],title:'乙',name:'乙交付.txt',path:path+'/乙交付.txt'}
  const switchTo=async(first)=>{
    state.source=true
    state.isDefault=first
    state.location=first?source:path
    state.files=first?[A,B]:[next]
    await key('Meta+,')
    await act(first?'reset':'folder')
    await p.waitForFunction(v=>source===v&&!loading&&!switching,state.location)
  }
  await switchTo(false)
  assert.deepEqual(await p.evaluate(()=>[prefs.draft,prefs.ocr,prefs.documents,prefs.tray.length,prefs.plans.length]),['',false,false,0,0])
  assert(!seen.some(r=>r.op==='read'&&r.id===next.id))
  await key('Meta+j')
  await act('carryOver')
  assert.equal(await loc('#draft').inputValue(),instruction)
  assert(await loc('[data-act=prompt]').isDisabled())
  await act('undoTray')
  await key('Escape')
  await loc('.hit').click()
  await loc('#detail [data-act=mark]').click()
  await key('Meta+j')
  await loc('#draft').fill('只使用乙项目')
  await act('prompt')
  assert(!sent('text').text.includes(instruction))
  await act('clearTray')
  await key('Escape')
  await switchTo(true)
  assert.deepEqual(await p.evaluate(()=>[prefs.draft,prefs.tray,prefs.documents,prefs.ocr]),[instruction,plan.ids,true,true])
  await switchTo(false)
  await key('Meta+j')
  await act('undoTray')
  assert.equal(await loc('#draft').inputValue(),'只使用乙项目')
})

test('resume changed work and refresh the filmstrip while editing', {files:[A,B],prefs:core},async({p,state,key,act,loc,refresh})=>{
  await loc('#resume').waitFor()
  await loc('.hit').click()
  await loc('#note').fill('保留编辑焦点')
  await loc('#note').evaluate(n=>n.setSelectionRange(2,4))
  const newFile={...A,id:ids(999),identity:ids(998),modified:A.modified+600,name:'最新版.png',path:A.path.replace(A.name,'最新版.png')}
  state.files=[newFile,A,B]
  await refresh()
  assert.equal(await loc('#film .frame').count(),3)
  assert.equal(await loc('#detail .fileName').textContent(),A.name)
  assert.deepEqual(await loc('#note').evaluate(n=>[n.value,n.selectionStart,n.selectionEnd,n===document.activeElement]),['保留编辑焦点',2,4,true])
  await act('reviewNew')
  await loc('#wipe').waitFor()
  assert.deepEqual(await loc('.labels span').allTextContents(),[A.name,newFile.name])
  await key('Escape');await key('Escape')
  await p.reload()
  await loc('#resume [data-act=compareNew]').waitFor()
  await act('compareNew')
  await loc('#wipe').waitFor()
  await key('Escape')
  state.files=[newFile,{...A,modified:A.modified+22},B]
  await refresh()
  assert.match(await loc('#resume').innerText(),/已更新/)
  await act('resume')
  await loc('.pickTitle').first().click()
  const extra={...C,id:ids(78)}
  state.files.push(extra)
  await refresh()
  assert.equal(await loc('#film .frame').count(),2)
})

test('persistent failure, rescue text, retry and flush the last edit', {files:[A],prefs:{}},async({p,loc,act,state,sent})=>{
  await loc('.hit').click()
  await p.evaluate(()=>window.finishWriting())
  state.throwOp='save'
  await loc('#note').fill('别丢最后一个字')
  await loc('#saveState').waitFor()
  assert.equal(await p.evaluate(()=>window.finishWriting()),false)
  await p.waitForFunction(()=>!document.querySelector('#toast').classList.contains('show'))
  assert(await loc('#saveState').isVisible())
  await act('rescueText')
  assert.equal(sent('copyDraft').text,'别丢最后一个字')
  state.throwOp=''
  await act('retrySave')
  await loc('#saveState').waitFor({state:'hidden'})
  assert.equal(JSON.parse(state.prefs).note[A.id],'别丢最后一个字')
  state.saveDelay=120
  await loc('#note').fill('上一次写入')
  await p.evaluate(()=>{void window.finishWriting()})
  await loc('#note').fill('最后一次写入')
  assert.equal(await p.evaluate(()=>window.finishWriting()),true)
  await p.reload()
  await loc('.hit').click()
  assert.equal(await loc('#note').inputValue(),'最后一次写入')
})

test('empty space near storage limit, reduce and retry without losing text', {files:[A],prefs:{},limit:1450},async({p,loc,act,state})=>{
  await loc('.hit').click()
  await loc('#note').fill('字'.repeat(500))
  await loc('#saveState').waitFor()
  assert.match(await loc('#saveState').innerText(),/已满.*备注.*KB/)
  assert.equal((await loc('#note').inputValue()).length,500)
  await loc('#note').fill('保留这句')
  await act('retrySave')
  assert.equal(JSON.parse(state.prefs).note[A.id],'保留这句')
})

function many(n){
  return Array.from({length:n},(_,i)=>({...files[13],id:ids(500+i),identity:ids(20000+i),
    path:'/Users/fixture/Documents/Codex/2026-02-18/test/outputs/'+i+'.txt',name:i+'.txt',
    title:'样本',project:'test',bytes:65536,modified:1774567890-i}))
}
const docs=many(129),query='末页关键字'
const text=Object.fromEntries(docs.map((a,i)=>[a.id,i===128?query:'a'.repeat(65536)]))
test('bounded index and an on-demand pass over the rest', {files:docs,prefs:{group:false,documents:true},text},async({p,loc,act,seen,key})=>{
  await p.waitForFunction(()=>searchSources.documents.limited)
  await loc('#q').fill(query)
  await loc('#coverage').waitFor()
  assert.match(await loc('#coverage').innerText(),/128 \/ 129/)
  assert.match(await loc('.empty h3').textContent(),/已检索/)
  assert.equal(seen.filter(r=>r.op==='read').length,128)
  await act('searchMore')
  await loc('.hit').waitFor()
  assert.equal(await loc('.hit').getAttribute('data-id'),docs[128].id)
  assert.equal(await p.evaluate(()=>foundText.size),128)
  await key('Meta+,')
  await loc('#documents').uncheck()
  assert.equal(await p.evaluate(()=>foundText.size+supplement.hits.size),0)
})
test('read failure is visible and retried on refresh', {files:[docs[128]],prefs:{group:false,documents:true},text,throwOp:'read'},async({p,state,loc,act,refresh})=>{
  await loc('#q').fill(query)
  await loc('[data-act=retryRead]').waitFor()
  assert.match(await loc('#coverage').innerText(),/读取失败/)
  state.throwOp=''
  await refresh()
  await loc('.hit').waitFor()
  assert(await loc('#coverage').isHidden())
  state.files=[{...docs[128],modified:200000}]
  state.throwOp='read'
  await refresh()
  await loc('[data-act=retryRead]').waitFor()
  state.throwOp=''
  await act('retryRead')
  await loc('.hit').waitFor()
})
const large=many(2000)
test('2,000 refs, coalesced draft input and exit barrier', {files:large,prefs:{group:false,tray:large.map(f=>f.id),references:entries(large)}},async({p,state,loc,seen,key})=>{
  await key('Meta+j')
  await p.evaluate(()=>window.finishWriting())
  const start=seen.length
  await loc('#draft').pressSequentially('abcdefghij')
  await p.evaluate(()=>window.finishWriting())
  const writes=seen.slice(start).filter(r=>r.op==='save')
  assert.equal(writes.length,1)
  assert.equal(JSON.parse(state.prefs).draft,'abcdefghij')
  console.log('WRITE',engine,writes.length,Buffer.byteLength(writes[0].data))
})

test('date aliases, filename disambiguation and keyboard continuity', {files:[A,B].map((a,i)=>({...A,id:a.id,identity:a.identity,modified:new Date(2026,2,22,12).getTime()/1000,project:'品牌'+i,title:'品牌'+i,path:A.path.replace('demo-1','client'+i)})),prefs:{group:false}},async({p,loc,key,seen})=>{
  assert.notEqual(...await loc('.hit').evaluateAll(list=>list.map(n=>n.getAttribute('aria-label'))))
  for(const q of ['3月22日','2026-03-22','2026-02-18']){
    await loc('#q').fill(q)
    await p.waitForFunction(q=>terms[0]===q,q)
    assert.equal(await loc('.hit').count(),2)
    assert.equal(await loc('.matchLabel').first().textContent(),q==='2026-02-18'?'创建于':'修改于')
    assert.deepEqual((await loc('.hit .caption').allTextContents()).map(t=>t.match(/品牌\d/)?.[0]).sort(),['品牌0','品牌1'])
  }
  await loc('#sort').focus()
  await loc('#sort').selectOption('old')
  assert(await loc('#sort:focus').count())
  await loc('[data-act=beginBatch]').focus()
  await key('Enter')
  assert(await loc('.hit:focus').count())
  await key('Escape')
  await loc('.hit').first().focus()
  await key('Enter')
  await loc('#detail [data-act=star]').focus()
  await key('Space')
  assert.equal(seen.some(s=>s.op==='quick'),false)
  assert(await loc('#detail .liked').count())
})

test('focus on navigation, minimum window footer and hidden changes', {files:[A,B],prefs:core},async({p,loc,key,act})=>{
  await p.setViewportSize({width:790,height:535})
  await loc('.hit').first().focus()
  await key('Enter')
  await key('ArrowRight')
  assert.equal(await p.evaluate(()=>document.activeElement.closest('dialog')?.id),'detail')
  await key('Escape')
  await key('Meta+j')
  await loc('summary').click()
  await loc('[data-act=moveDown]').first().click()
  assert(await loc('.review').isVisible())
  assert(await loc('.footButtons').evaluate(n=>{
    const r=n.getBoundingClientRect()
    const dialog=n.closest('dialog').getBoundingClientRect()
    return r.bottom<=dialog.bottom+1&&r.top>=dialog.top&&r.bottom<=innerHeight&&n.scrollWidth===n.clientWidth
  }))
  await act('acceptOrder')
  assert(await loc('[data-act=prompt]').isEnabled())
})

test('multi-select refresh cannot silently shorten the copied set', {files:[A,B],prefs:{group:false}},async({p,state,key,loc,act,refresh,sent})=>{
  await loc('.hit').first().focus()
  await key('Meta+a')
  state.files=[B]
  await refresh()
  assert(await loc('[data-act=copyChosen]').isDisabled())
  assert(await loc('[data-act=addChosen]').isDisabled())
  await p.evaluate(()=>act('copyChosen'))
  assert.equal(sent('files'),undefined)
  await act('dropMissing')
  await act('copyChosen')
  await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('已复制'))
  assert.deepEqual(sent('files').ids,[B.id])
})

test('same path changed, choose the replacement and preserve the decision', {files:[A,B],prefs:core},async({p,state,loc,act,key,refresh,sent})=>{
  state.files=[{...A,identity:ids(809),modified:A.modified+121},B]
  await refresh()
  await loc('#resume [data-act=repair]').click()
  assert.equal(await loc('.resolveOption').count(),1)
  await loc('.resolveOption button').click()
  await p.evaluate(()=>window.finishWriting())
  await p.reload()
  await loc('.hit').first().waitFor()
  await key('Meta+j')
  await act('prompt')
  assert.deepEqual(sent('text').ids,[A.id,B.id])
  assert.equal(JSON.parse(state.prefs).references[A.id],ids(809))
})

test('follow dark and light appearance, including the recovery bar and tray', {files:[A,B],prefs:core},async({p,loc,key})=>{
  const colors=selector=>loc(selector).first().evaluate(node=>{
    const rgb=s=>s.match(/\d+(\.\d+)?/g).slice(0,3).map(a=>Number(a)/255)
    const luminance=c=>rgb(c).reduce((sum,n,i)=>sum+[.2126,.7152,.0722][i]*(n<=.04045?n/12.92:((n+.055)/1.055)**2.4),0)
    const text=luminance(getComputedStyle(node).color)
    while(node&&getComputedStyle(node).backgroundColor==='rgba(0, 0, 0, 0)')node=node.parentElement
    const bg=luminance(getComputedStyle(node).backgroundColor)
    return (Math.max(text,bg)+.05)/(Math.min(text,bg)+.05)
  })
  for(const colorScheme of ['dark','light']){
    await p.emulateMedia({colorScheme})
    await p.waitForFunction(dark=>getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()===(dark?'#132021':'#fff'),colorScheme==='dark')
    for(const el of ['h1','#resume .primary','.resumeText span','.navItem.active','.trayBtn']){
      assert(await colors(el)>=4.5,el+' contrast '+colorScheme)
    }
    await key('Meta+j')
    for(const el of ['#draft','.pickTitle span','#panel .primary','#panel .secondary']){
      assert(await colors(el)>=4.5,el+' contrast '+colorScheme)
    }
    await key('Escape')
  }
})

test('undo protects a reference replaced while the tray was empty', {files:[A],prefs:{tray:[A.id],references:entries([A])}},async({p,state,loc,key,act,refresh})=>{
  await key('Meta+j')
  await loc('#draft').fill('保留原版本')
  assert(await loc('[data-act=removeFiles]').isVisible())
  await act('clearTray')
  state.files=[{...A,identity:ids(1800),modified:A.modified+330}]
  await refresh()
  await act('undoTray')
  assert(await loc('[data-act=prompt]').isDisabled())
  assert.match(await loc('.pickTitle').textContent(),/同名文件已被替换/)
  assert.equal(await loc('#draft').inputValue(),'保留原版本')
  assert.equal(await p.evaluate(()=>prefs.references[prefs.tray[0]]),A.identity)
})


test('three references keep their original positions when the middle file disappears',
  {files:[A,C],prefs:{tray:[A.id,B.id,C.id],draft:'把第 3 份的字放在第 1 份上',references:entries([A,B,C]),versions:{[B.id]:{name:B.name}}}},
  async({p,key,loc,act,sent})=>{
    await key('Meta+j')
    assert.deepEqual(await loc('.pick .sequence').allTextContents(),['1','2','3'])
    assert.match(await loc('.pick').nth(1).textContent(),/找不到原件/)
    assert(await loc('[data-act=prompt]').isDisabled())
    await act('files')
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('已复制'))
    assert.deepEqual(sent('files').ids,[A.id,C.id])
    await act('forgetMissing')
    assert.match(await loc('.orderDiff').textContent(),/2 → 已移除.*B-旧稿.*3 → 2/)
    assert(await loc('[data-act=prompt]').isDisabled())
    await loc('#draft').fill('把第 2 份的字放在第 1 份上')
    await act('acceptOrder')
    await act('prompt')
    assert.deepEqual(sent('text').ids,[A.id,C.id])
  })

test('selection survives two scans without adopting a replacement at the same path',
  {files:[A,B],prefs:{group:false}},async({p,key,state,refresh,loc,act,sent})=>{
    await loc('.hit').first().focus()
    await key('Meta+a')
    state.files=[B]
    await refresh()
    state.files=[{...A,identity:ids(707)},B]
    await refresh()
    await p.evaluate(()=>act('copyChosen'))
    assert.equal(sent('files'),undefined)
    assert(await loc('#repair').isVisible())
    await loc('#repair [data-act=useFile]').first().click()
    state.files.push(C)
    await refresh()
    await act('copyChosen')
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('已复制'))
    assert.deepEqual(sent('files').ids,[A.id,B.id])
  })

test('local midnight across years keeps the project date separate from the modification date',
  {files:[{...A,modified:Date.parse('2027-01-01T02:00:00Z')/1000}],prefs:{group:false},timezoneId:'America/Los_Angeles'},
  async({p,loc})=>{
    for(const q of ['2026-12-31','2026年12月31日','12月31日','2026年2月18日','2027-01-01']){
      await loc('#q').fill(q)
      await p.waitForFunction(q=>terms[0]===q,q)
      assert.equal(await loc('.hit').count(),q==='2027-01-01'?0:1)
    }
  })

test('a failed supplementary read can be retried after reaching the index limit',
  {files:docs,prefs:{documents:true,group:false},text},async({p,loc,state,act,seen})=>{
    await p.waitForFunction(()=>searchSources.documents.limited)
    await loc('#q').fill(query)
    state.throwOp='read'
    await act('searchMore')
    await loc('[data-act=retryRead]').waitFor()
    assert.equal(await loc('.hit').count(),0)
    state.throwOp=''
    await act('retryRead')
    await p.waitForFunction(()=>!supplement.working)
    assert.equal(await loc('.hit').count(),1)
    assert.equal(seen.filter(r=>r.op==='read').length,130)
    assert.equal(await p.evaluate(()=>foundText.size),128)
  })

;(async()=>{
 const browser=await newBrowser(engine)
 try{
   for(const {title,setup,fn} of tests){
     const {page:p,errors,seen,state}=await fakePage(browser,{...setup,prefs:JSON.stringify(setup.prefs)})
     const loc=s=>p.locator(s)
     const act=async name=>{
       const sentBefore=seen.filter(r=>r.op==='text').length
       await loc('[data-act='+name+']:visible').first().click()
       if(name==='prompt'){
         await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('指令已复制'))
         assert.equal(seen.filter(r=>r.op==='text').length,sentBefore+1)
       }
     }
     const key=k=>p.keyboard.press(k)
     const sent=op=>seen.findLast(m=>m.op===op)
     const refresh=()=>p.evaluate(async()=>{await refreshLibrary()})
     p.setDefaultTimeout(10000)
     try{
       await fn({p,state,loc,act,key,seen,sent,refresh})
       assert.deepEqual(errors,[])
       console.log('PASS',engine,title)
     }catch(e){
       console.error('FAIL',engine,title,e,errors)
       process.exitCode=1
     }finally{await p.close()}
   }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
