'use strict'
const assert=require('node:assert/strict')
const {newBrowser,fakePage,files,ids}=require('./fixture.cjs')
const engine=process.argv[2]||'webkit'

;(async()=>{
  const browser=await newBrowser(engine)
  try{
    const title='蓝调·笔记'
    const doc={...files[13],identity:ids(90),name:'笔记.md',ext:'md',title}
    const text='行文示例\n'.repeat(60)+'海上航线 <img id=bad> #77'
    const {page:p,state,seen,errors}=await fakePage(browser,{
      files:[doc,files[0],files[1],files[14]],
      text:{[doc.id]:text},
      prefs:JSON.stringify({stars:[doc.id],note:{[doc.id]:'保留页脚'},tray:[doc.id],group:false})
    })
    const l=s=>p.locator(s)
    const key=k=>p.keyboard.press(k)
    const search=async(q,n)=>{
      await l('#q').fill(q)
      await p.waitForFunction(([q,n])=>terms.join(' ')===trim(q)&&displays.length===n,[q,n])
    }
    const pref=()=>JSON.parse(state.prefs)
    const reads=()=>seen.filter(r=>r.op==='read')
    const refresh=async()=>p.evaluate(async()=>{await refreshLibrary()})
    const toggle=async id=>{
      await key('Meta+,')
      await l('#'+id).click()
      await key('Escape')
    }
    await search('保留页脚',1)
    assert.equal(await l('.matchLabel').textContent(),'备注')
    await search('海上航线',0)
    assert.equal(reads().length,0)
    await toggle('documents')
    await l('.meta mark').waitFor()
    assert.equal(await l('.meta mark').textContent(),'海上航线')
    assert.deepEqual(reads().map(m=>m.id),[doc.id])
    await search('蓝调 海上航线',1)
    await l('.hit').click()
    await l('.excerpt mark').waitFor()
    assert.equal(await l('.excerpt mark').textContent(),'海上航线')
    assert(await l('.excerpt').evaluate(view=>view.scrollTop>0))
    assert.equal(await l('#bad').count(),0)
    await key('Escape')
    assert(!state.prefs.includes('海上航线'))
    await toggle('ocr')
    await p.waitForFunction(()=>foundText.size===3)
    await toggle('documents')
    assert.equal(await l('.hit').count(),0)
    assert.equal(await p.evaluate(()=>foundText.size),2)
    await search(state.ocr,1)
    assert.equal(await l('.matchLabel').textContent(),'画面')
    await toggle('ocr')
    assert.equal(await p.evaluate(()=>foundText.size),0)
    state.readDelay=400
    await toggle('documents')
    await toggle('documents')
    await p.waitForTimeout(450)
    assert.equal(await p.evaluate(()=>foundText.size),0)
    console.log('PASS',engine,'explicit opt-in, match context, escaped document, separate indices, cancellation')

    const renamed={...doc,id:ids(101),name:'新笔记.md',path:doc.path.replace(doc.name,'新笔记.md')}
    state.files=[renamed,...state.files.slice(1)]
    await p.reload()
    await p.waitForFunction(id=>prefs.stars.includes(id),renamed.id)
    assert.deepEqual(pref().tray,[renamed.id])
    assert.equal(pref().note[renamed.id],'保留页脚')
    assert.equal(pref().note[doc.id],undefined)
    const draft='沿用标题'
    await key('Meta+j')
    await l('#draft').fill(draft)
    await l('[data-act=namePlan]').click()
    await l('#planName').fill('常用材料')
    await key('Enter')
    await l('#nameEntry').waitFor({state:'hidden'})
    await key('Escape')
    state.files=[doc,...state.files.slice(1)]
    await refresh()
    assert.deepEqual(pref().plans[0].ids,[doc.id])
    assert.equal(pref().draft,draft)
    assert.deepEqual(pref().recents,[doc.id])
    state.files=[renamed,{...renamed,id:ids(102),name:'同名副本.md',path:renamed.path+'-copy'}]
    await refresh()
    assert.deepEqual(pref().tray,[doc.id])
    assert.equal(pref().note[doc.id],'保留页脚')
    state.files=[{...renamed,identity:ids(103)}]
    await refresh()
    assert.deepEqual(pref().tray,[doc.id])
    assert.deepEqual(errors,[])
    console.log('PASS',engine,'legacy favorites, rename after restart, notes, recents, plans, ambiguity')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
