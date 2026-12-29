'use strict'
const assert=require('node:assert/strict')
const {newBrowser,fakePage,ids,files}=require('./fixture.cjs')
const engine=process.argv[2]||'webkit'
const large=Array.from({length:2000},(_,i)=>({
  ...files[14],id:ids(100+i),name:'设计-'+i+'.js',
  path:'/Users/fixture/Codex/2026-02-19/sketch/outputs/设计-'+i+'.js',
  modified:200000-i
}))

;(async()=>{
  const browser=await newBrowser(engine)
  try{
    const {page:p,errors,state}=await fakePage(browser,{files:large,prefs:'{"group":false}'})
    await p.waitForFunction(()=>document.querySelector('#tally').textContent==='2000 项')
    const loc=s=>p.locator(s)
    const frame=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))))
    async function checkScroll(fraction){
      await p.evaluate(f=>{el.scroll.scrollTop=f*(el.scroll.scrollHeight-el.scroll.clientHeight)},fraction)
      await frame()
      const {count,first,last,visible,positions}=await p.evaluate(()=>{
        const cards=Array.from(document.querySelectorAll('.item'))
        const view=el.scroll.getBoundingClientRect()
        const visible=cards.filter(node=>{
          const box=node.getBoundingClientRect()
          return box.top<view.bottom && box.bottom>view.top
        })
        return {count:cards.length,first:+cards[0].dataset.index,last:+cards.at(-1).dataset.index,
          visible:visible.map(node=>+node.dataset.index),
          positions:cards.every(c=>+c.getAttribute('aria-posinset')===+c.dataset.index+1&&c.getAttribute('aria-setsize')==='2000')}
      })
      assert(count<100&&last-first+1===count&&positions)
      assert(visible.length>0,'empty viewport at '+fraction)
      if(!fraction)assert.equal(visible[0],0)
      if(fraction===1)assert.equal(visible.at(-1),1999)
      return visible
    }
    for(const layout of ['grid','list']){
      await loc('#tools [data-act='+layout+']').click()
      for(const f of [0,.1,.12,.9,.25,.72,1])await checkScroll(f)
      await loc('.hit').last().click()
      await loc('#detail[open]').waitFor()
      assert.equal(await loc('.fileName').textContent(),'设计-1999.js')
      await p.keyboard.press('ArrowLeft')
      assert.equal(await loc('#film .on').getAttribute('title'),'设计-1998.js')
      assert(await loc('#film .on').evaluate(n=>n.offsetLeft>=n.offsetParent.scrollLeft && n.offsetLeft+n.offsetWidth<=n.offsetParent.scrollLeft+n.offsetParent.clientWidth+1))
      assert(await loc('.frame').count()<100)
      await p.keyboard.press('Escape')
      await loc('#detail').waitFor({state:'hidden'})
      await checkScroll(1)
      await checkScroll(0)
      await loc('.hit').first().focus()
      for(let i=0;i<38;i++)await p.keyboard.press('ArrowRight')
      assert.equal(await loc('.hit:focus').getAttribute('data-id'),ids(138))
      const before=await checkScroll(.48)
      await p.setViewportSize(layout==='grid'?{width:790,height:535}:{width:1470,height:880})
      await frame()
      assert(await loc(`[data-index="${before[0]}"]`).isVisible())
      await checkScroll(1)
    }
    await loc('#q').fill('设计-1973')
    await p.waitForFunction(()=>el.grid.querySelectorAll('.hit').length===1)
    assert.equal(await loc('.hit').getAttribute('data-id'),ids(2073))
    await p.evaluate(()=>{window.cover=el.grid.firstElementChild})
    await loc('.tileBtns [data-act=star]').click()
    assert(await p.evaluate(()=>window.cover===el.grid.firstElementChild))
    assert.deepEqual(JSON.parse(state.prefs).stars,[ids(2073)])
    await p.keyboard.press('Escape')
    await loc('.hit').first().focus()
    await p.keyboard.press('Meta+a')
    await loc('[data-act=addChosen]').click()
    assert.equal(JSON.parse(state.prefs).tray.length,large.length)
    await p.keyboard.press('Meta+j')
    await loc('.picks').evaluate(n=>{n.scrollTop=n.scrollHeight})
    await frame()
    assert(await loc('.pick').count()<50)
    assert.equal(await loc('.pickTitle').last().getAttribute('data-id'),ids(2099))
    await loc('[data-act=moveUp]').last().click()
    assert.deepEqual(await p.evaluate(()=>prefs.tray.slice(-2)),[ids(2099),ids(2098)])
    await p.waitForFunction(()=>stored===edited)
    assert.deepEqual(JSON.parse(state.prefs).tray.slice(-2),[ids(2099),ids(2098)])
    await p.keyboard.press('Escape')
    await p.close()
    assert.deepEqual(errors,[])
    console.log('PASS',engine,'2000 files, resize, scroll, last item, filmstrip, keyboard, filter, stable favorite, bulk tray')

    const images=large.slice(0,680).map((a,i)=>({...a,kind:'image',ext:'png',name:'封面'+i+'.png'}))
    const slow=await fakePage(browser,{files:images,prefs:'{"group":false}',delay:250})
    await slow.page.waitForFunction(()=>pendingPreviews.size>0)
    assert.equal(slow.seen.filter(r=>r.op==='thumb').length,3)
    await slow.page.evaluate(()=>{el.scroll.scrollTop=el.scroll.scrollHeight})
    await slow.page.waitForSelector('[data-index="679"] .media.loaded img')
    assert(slow.seen.filter(r=>r.op==='thumb').length<30)
    assert.deepEqual(slow.errors,[])
    console.log('PASS',engine,'slow thumbnails, skipped stale work, final image decoded')
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
