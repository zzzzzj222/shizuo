'use strict'
// Regression paths that cross more than one screen, with the real UI and an isolated file bridge.
const {newBrowser,fakePage,files,ids}=require('./fixture.cjs')
const assert=require('node:assert/strict')
const engine=process.argv[2]||'webkit'
const mac=engine==='webkit',platform=mac?'macos':'windows'
const root=mac?'/Users/fixture/Documents/Codex':'D:\\Codex',sep=mac?'/':'\\'
const make=(i,name,project='画册',base=root)=>({...files[0],id:ids(500+i),name,title:project,project,identity:'object-'+i,
  path:[base,'2026-12-01',project,'outputs',name].join(sep),ext:name.split('.').pop(),kind:name.endsWith('.png')?'image':'doc',
  day:'2026-12-01',modified:1796100000-i})
const a=make(1,'蓝版.png'),b=make(2,'金版.png'),c=make(3,'帆船.png','独立项目')
const plan={title:'首轮',draft:'第 1 份用构图，第 2 份用配色。',ids:[a.id,b.id]}
const pending={tray:plan.ids,draft:plan.draft}
let browser
async function test(label,opts,verify){
  const {page:p,errors,state,seen}=await fakePage(browser,{platform,location:root,files:[a,b,c],...opts,prefs:JSON.stringify({group:false,...opts.prefs})})
  const loc=s=>p.locator(s)
  const click=op=>loc('[data-act='+op+']').filter({visible:true}).first().click()
  const escape=()=>p.keyboard.press('Escape')
  const close=async()=>{for(let n=0;n<5&&await loc('dialog[open]').count();n++)await escape()}
  const flush=async()=>assert.equal(await p.evaluate(()=>window.finishWriting()),true)
  const ready=()=>p.waitForFunction(()=>!loading&&!!scanSignature&&!switching)
  const refresh=async files=>{state.files=files;await p.evaluate(()=>refreshLibrary(true))}
  const reopen=async()=>{await flush();await p.reload();await ready()}
  const tray=async()=>{await p.keyboard.press((mac?'Meta':'Control')+'+j');await loc('#panel.tray').waitFor()}
  p.setDefaultTimeout(6500)
  try{
    await ready()
    await verify({p,state,seen,loc,click,close,escape,flush,refresh,reopen,tray})
    await flush()
    assert.deepEqual(errors,[])
    console.log('PASS',engine,label)
  }catch(err){console.error('FAIL',engine,label,err.stack,errors);process.exitCode=1}
  finally{await p.close()}
}
async function run(){
  for(const deleted of [false,true]){
    const prefs={stars:[a.id],...(deleted?{plans:[plan]}:pending)}
    await test('relink cannot merge references in '+(deleted?'a deleted plan':'tray undo'),{prefs},async({p,loc,tray,click,close,refresh,reopen})=>{
      await tray()
      if(deleted){await click('plans');await click('deletePlan')}else await click('clearTray')
      await close();await refresh([b,c])
      await loc('[data-page=heart]').click();await click('missingStars');await click('repair')
      assert.equal(await loc('#candidates [data-id="'+b.id+'"]:enabled').count(),0)
      await p.evaluate(([old,id])=>resolveReference(old,id),[a.id,b.id])
      assert.deepEqual(await p.evaluate(()=>prefs.stars),[a.id])
      await loc('#candidates [data-id="'+c.id+'"]').click()
      await close();await tray()
      if(deleted){await click('plans');await click('undoDelete');await click('loadPlan')}
      else await click('undoTray')
      await reopen()
      assert.deepEqual(await p.evaluate(()=>[prefs.tray,prefs.draft]),[[c.id,b.id],plan.draft])
    })
  }
  await test('pending order survives carry, relink, reload and copy guard',{prefs:pending},async({p,state,seen,loc,tray,click,close,flush,reopen})=>{
    await tray();await click('moveDown')
    await close();await flush()
    const dest=mac?'/Users/fixture/画室':'E:\\画室',x=make(11,a.name,'重印',dest),y=make(12,b.name,'重印',dest)
    Object.assign(state,{location:dest,isDefault:false,source:true,files:[x,y]})
    await click('settings');await click('folder')
    await p.waitForFunction(r=>source===r&&!loading&&!switching,dest)
    await tray();await click('carryOver')
    for(const f of [y,x]){
      await loc('#panel .pickTitle[data-act=repair]').first().click()
      await loc('#candidates [data-id="'+f.id+'"]').click()
    }
    await reopen();await tray()
    assert.deepEqual(await p.evaluate(()=>[prefs.tray,prefs.previousOrder]),[[y.id,x.id],[x.id,y.id]])
    assert.match(await loc('.orderDiff').textContent(),/1 → 2.*蓝版/)
    for(const op of ['namePlan','prompt'])assert.ok(await loc('#panel [data-act='+op+']').isDisabled())
    await p.evaluate(()=>copyChecked('prompt'))
    assert.ok(!seen.some(r=>r.op==='text'))
    await click('acceptOrder');await click('prompt')
    await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('指令已复制'))
    assert.deepEqual(seen.findLast(r=>r.op==='text').ids,[y.id,x.id])
  })
  await test('old slots survive removal, clearing, undo, switching and reopening',
    {prefs:pending},async({p,tray,state,loc,click,close,reopen})=>{
      await tray()
      await click('unmark')
      await click('clearTray')
      await click('undoTray')
      await close()
      const dest=mac?'/Users/fixture/排印':'E:\\排印',y=make(19,b.name,'本地',dest)
      Object.assign(state,{location:dest,source:true,isDefault:false,files:[y]})
      await click('settings');await click('folder')
      await p.waitForFunction(r=>source===r&&!loading&&!switching,dest)
      await tray();await click('carryOver')
      await loc('#panel .pickTitle[data-act=repair]').first().click();await click('useFile')
      await reopen();await tray()
      const note=await loc('.orderDiff').textContent()
      assert.match(note,/1 → 已移除.*蓝版/)
      assert.match(note,/2 → 1.*金版/)
      assert.ok(await loc('#panel [data-act=prompt]').isDisabled())
    })
  await test('carrying a confirmed order does not ask to review it again',
    {prefs:pending},async({p,state,tray,loc,click,reopen})=>{
      const dest=mac?'/Users/fixture/复印':'E:\\复印',x=make(14,a.name,'本库',dest),y=make(15,b.name,'本库',dest)
      Object.assign(state,{location:dest,source:true,isDefault:false,files:[y,x]})
      await click('settings');await click('folder')
      await p.waitForFunction(r=>source===r&&!loading&&!switching,dest)
      await tray();await click('carryOver')
      for(const id of [x.id,y.id]){
        await loc('#panel .pickTitle[data-act=repair]').first().click()
        await loc('#candidates [data-id="'+id+'"]').click()
      }
      await reopen();await tray()
      assert.equal(await loc('.review').count(),0)
      assert.ok(await loc('#panel [data-act=prompt]').isEnabled())
      assert.deepEqual(await p.evaluate(()=>prefs.tray),[x.id,y.id])
    })
  await test('undo delete keeps both plans with unique titles',{prefs:{plans:[plan]},
      importPlan:{format:'shizuo.plan',version:1,title:plan.title,draft:'新方案',files:[{name:c.name}]}},async({p,tray,click,reopen})=>{
    await tray();await click('plans');await click('deletePlan');await click('importPlan')
    await click('finishTransfer');await click('undoDelete');await reopen()
    const saved=await p.evaluate(()=>prefs.plans)
    assert.equal(saved.length,2)
    assert.equal(new Set(saved.map(r=>r.title)).size,2)
    assert.equal(saved.find(r=>r.ids.length===1).title,plan.title)
    assert.deepEqual(saved.find(r=>r.ids.length===2).ids,plan.ids)
    assert.equal(saved.find(r=>r.ids.length===2).draft,plan.draft)
  })
  const d=make(4,'第一章.md'),e=make(5,'第二章.md')
  await test('reader scroll and focus survive another project and a new sibling',
    {files:[d,e,c],text:{[d.id]:'观察日记，记录新发现。\n'.repeat(240),[e.id]:'第二章'}},async({p,seen,loc,refresh})=>{
    await loc('.hit[data-id="'+d.id+'"]').click()
    const read=loc('.viewer .excerpt')
    await read.focus();await read.evaluate(n=>n.scrollTop=1234)
    const other={...c,bytes:c.bytes+80}
    for(const list of [[d,e,other],[d,e,make(6,'第三章.md'),other]]){
      await refresh(list)
      assert.equal(await read.evaluate(n=>n===document.activeElement&&n.scrollTop),1234)
    }
    assert.equal(seen.filter(r=>r.op==='excerpt').length,1)
    await p.keyboard.press('ArrowDown')
    assert.equal(await read.evaluate(n=>n.scrollTop),1274)
    assert.deepEqual(await p.evaluate(()=>[detailID,prefs.recents]),[d.id,[d.id]])
    await p.keyboard.press('ArrowRight')
    await p.waitForFunction(id=>detailID===id,e.id)
  })
  await test('a stale conversation action refreshes its own link without moving the reader',
    {files:[{...d,thread:'example'},e],text:{[d.id]:'原件正文阅读。\n'.repeat(180)}},async({p,loc,click,seen,state})=>{
      await loc('.hit').first().click()
      const area=loc('.viewer .excerpt')
      await area.evaluate(n=>n.scrollTop=811)
      state.files=[{...d,thread:''},e]
      state.throwOp='thread'
      await click('thread')
      await p.waitForFunction(()=>!loading&&!document.querySelector('[data-act=thread]'))
      assert.equal(await area.evaluate(n=>n.scrollTop),811)
      assert.equal(seen.filter(r=>r.op==='thread').length,1)
      assert.ok((await loc('#toast').textContent()).includes('thread'))
    })
  await test('reader shows a changed edition and refuses to reuse a replaced original',
    {files:[d,e],text:{[d.id]:'第一版。\n'.repeat(210)}},async({p,loc,state,refresh,seen})=>{
      await loc('.hit').first().click()
      const read=loc('.viewer .excerpt')
      await read.focus();await read.evaluate(n=>n.scrollTop=740)
      state.text[d.id]='第二版。\n'.repeat(210)
      const edit={...d,modified:d.modified+42}
      await refresh([edit,e])
      await p.waitForFunction(()=>document.querySelector('.viewer .excerpt')?.textContent.includes('第二版'))
      assert.equal(await read.evaluate(n=>n===document.activeElement&&n.scrollTop),740)
      state.text[d.id]='第三版。'
      await refresh([{...edit,identity:'new-file'},e])
      await loc('#detail .detailWarning').waitFor()
      assert.ok(!(await loc('#detail').innerText()).includes('第二版'))
      assert.equal(seen.filter(r=>r.op==='excerpt').length,3)
    })
  await test('reference numbers follow files across tray, group, selection and swap',
    {prefs:{tray:[b.id,a.id]}},async({p,loc,click,tray,close})=>{
    const check=async()=>{
      await loc('#wipe').waitFor()
      for(let i=0;i<2;i++){
        const result=await loc('.compareLabel').evaluateAll(rows=>rows.map(n=>[n.querySelector('span').textContent,n.querySelector('b').textContent]).sort())
        assert.deepEqual(result,[[a.name,'参考 2'],[b.name,'参考 1']].sort())
        await click('swap')
      }
      await close()
    }
    await tray();await click('compare');await check()
    await loc('.hit').first().click();await click('pair');await check()
    await click('beginBatch');await loc('.hit').nth(0).click();await loc('.hit').nth(1).click()
    await click('compareChosen');await check()
    assert.deepEqual(await p.evaluate(()=>prefs.tray),[b.id,a.id])
  })
  await test('unreferenced pair uses sides, never misleading reference numbers',{},async({loc,click})=>{
    await loc('.hit').first().click();await click('pair');await loc('#wipe').waitFor()
    for(let i=0;i<2;i++){
      assert.deepEqual(await loc('.compareLabel b').allTextContents(),['左','右'])
      await click('swap')
    }
  })
  const prefix='年度品牌画册第三轮调整与线下展厅系列海报设计最终交付给印刷供应商的矢量文件及效果图'
  const same=['春季版','秋季版'].map((x,i)=>make(10+i,'定稿.png',prefix+x))
  await test('long near-identical paths remain distinct and accessible before choosing',
    {files:same,importPlan:{format:'shizuo.plan',version:1,title:'印刷',draft:'用春季版',files:[{name:'定稿.png'}]}},
    async({p,loc,tray,click})=>{
      await p.setViewportSize({width:790,height:535})
      await tray();await click('plans');await click('importPlan');await click('chooseSlot')
      for(const [i,tail]of ['春季版','秋季版'].entries()){
        const row=loc('.candidate').nth(i)
        const marker=row.locator('.origin')
        assert.equal(await marker.count(),1)
        assert.ok((await marker.textContent()).includes(tail))
        assert.ok(await marker.evaluate(n=>n.scrollWidth<=n.clientWidth))
        const details=loc('#candidates details').nth(i)
        await details.locator('summary').focus();await p.keyboard.press('Enter')
        assert.ok((await details.innerText()).includes(same[i].path))
        await p.keyboard.press('Enter')
      }
      await loc('#transferQuery').fill('秋季版')
      assert.equal(await loc('.candidate').count(),1)
      await click('assignSlot')
      assert.ok((await loc('.slotText span').innerText()).includes('秋季版'))
    })
  await test('repair offers identical full path disclosure and filtering as import',
    {files:same,prefs:{stars:[a.id],versions:{[a.id]:{name:'待找回.png'}}}},async({p,loc,click})=>{
      await loc('[data-page=heart]').click();await click('missingStars');await click('repair')
      assert.equal(await loc('.candidate').count(),2)
      const details=loc('#candidates details').last()
      await details.locator('summary').click()
      assert.equal(await details.locator('div').textContent(),same[1].path)
      assert.deepEqual(await p.evaluate(()=>prefs.stars),[a.id])
      await loc('#findFile').fill('秋季版')
      await click('useFile')
      assert.deepEqual(await p.evaluate(()=>prefs.stars),[same[1].id])
    })
  const documents=Array.from({length:131},(_,i)=>make(i+300,'资料-'+i+'.txt','正文搜索'))
  const last=documents.at(-1),keyword='青松远航'
  await test('supplement keeps the same query across unrelated scans and evicts changed hits',
    {files:[...documents,c],prefs:{documents:true},read:({id})=>id===last.id?keyword:'a'.repeat(65536)},async({p,loc,refresh,seen,state})=>{
      await p.waitForFunction(()=>searchSources.documents.limited,null,{timeout:18000})
      const search=async()=>{
        await loc('#coverage [data-act=searchMore]').click()
        await p.waitForFunction(()=>!supplement.working&&supplement.hits.size===1)
      }
      await loc('#q').fill(keyword);await search()
      const unchanged=await loc('#coverage').innerText()
      await refresh([...documents,{...c,bytes:c.bytes+42}])
      assert.equal(await loc('.hit').count(),1)
      assert.equal(await loc('#coverage').innerText(),unchanged)
      assert.equal(seen.filter(v=>v.op==='read'&&v.id===last.id).length,1)
      const edited=documents.map(a=>a===last?{...a,modified:a.modified+40}:a)
      await refresh(edited)
      assert.equal(await loc('.hit').count(),0)
      assert.equal(await p.evaluate(()=>supplement.hits.size),0)
      await search()
      await refresh(edited.slice(0,-1))
      assert.equal(await loc('.hit').count(),0)
      assert.equal(await p.evaluate(()=>supplement.hits.size),0)
      await refresh(documents);await search()
      await loc('.readBtn').click()
      await loc('#documents').uncheck()
      assert.deepEqual(await p.evaluate(()=>[foundText.size,supplement.hits.size]),[0,0])
      assert.ok(!state.prefs.includes(keyword))
    })
  const many=Array.from({length:2000},(_,i)=>make(2000+i,'笔记-'+i+'.md','项目 '+Math.floor(i/20)))
  await test('long order review mounts a small window with keyboard access to the last item',
    {files:many,prefs:{tray:many.map(a=>a.id),draft:plan.draft}},async({p,loc,tray,click})=>{
      await tray();await click('unmark')
      assert.ok(await loc('.orderDiff div').count()<100)
      assert.match(await loc('.review').innerText(),/1,?999/)
      assert.ok(await loc('#panel [data-act=prompt]').isDisabled())
      await loc('.review summary').click()
      const view=loc('.orderDiff')
      await view.focus();await p.keyboard.press('End')
      await p.waitForFunction(()=>document.querySelector('.orderDiff')?.textContent.includes('2000 → 1999'))
      assert.ok(await loc('.orderDiff div').count()<100)
      await p.keyboard.press('Home')
      await p.waitForFunction(()=>document.querySelector('.orderDiff')?.textContent.includes('1 → 已移除'))
      await click('acceptOrder')
      assert.ok(await loc('#panel [data-act=prompt]').isEnabled())
    })
  await test('immediate undo and exit flush one consistent large tray',
    {files:many,prefs:{tray:many.map(a=>a.id),draft:plan.draft},saveDelay:40},async({p,tray,reopen,state})=>{
      await tray()
      await p.evaluate(()=>{reorderTray(prefs.tray[0],1);undoTray()})
      await reopen()
      const saved=JSON.parse(state.prefs)
      assert.deepEqual(saved.tray,many.map(a=>a.id))
      assert.equal(saved.previousOrder,null)
      await tray()
      await p.evaluate(()=>reorderTray(prefs.tray[0],1))
      await reopen()
      assert.deepEqual(await p.evaluate(()=>prefs.previousOrder),saved.tray)
      assert.deepEqual(await p.evaluate(()=>prefs.tray.slice(0,2)),[many[1].id,many[0].id])
    })
  if(!mac)await test('forced colors show exactly the selected checkmark',{},async({p,loc,click,seen})=>{
    await p.emulateMedia({forcedColors:'active'})
    await click('beginBatch');await loc('.hit').first().click()
    for(const mode of ['grid','list']){
      if(mode==='list')await click(mode)
      await loc('.hit').nth(1).hover()
      assert.equal(await loc('.hit[aria-pressed=true] .tick svg:visible').count(),1)
      assert.equal(await loc('.hit[aria-pressed=false] .tick svg:visible').count(),0)
    }
    await click('copyChosen');await p.waitForFunction(()=>document.querySelector('#toast').textContent.includes('已复制'))
    assert.deepEqual(seen.findLast(x=>x.op==='files').ids,[a.id])
  })
}
;(async()=>{browser=await newBrowser(engine);try{await run()}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1})
