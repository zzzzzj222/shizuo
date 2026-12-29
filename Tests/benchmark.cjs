'use strict'
// Measure JavaScript work through forced layout. No disk scanning, thumbnail
// decoding, search debounce, IPC round trip or on-screen paint is timed here.
const {newBrowser,fakePage,files,ids}=require('./fixture.cjs')
const assert=require('node:assert/strict')
const engine=process.argv[2]||'webkit'
const count=2000
const samples=Array.from({length:count},(_,i)=>({
  ...files[14],name:(i%2?'蓝调':'日落')+'画册 '+i+'.js',id:ids(i+1),
  path:'/Users/fixture/2026-12-18/demo-'+Math.floor(i/100)+'/outputs/设计-'+i+'.js',
  modified:99999999-i
}))

;(async()=>{
  const browser=await newBrowser(engine)
  try{
    const {page,errors}=await fakePage(browser,{files:samples,prefs:'{"group":false}'})
    const report=await page.evaluate(async()=>{
      const measure=async run=>{
        const values=[]
        for(let n=0;n<7;n++){
          const start=performance.now()
          await run(n)
          void el.grid.offsetHeight
          values.push(performance.now()-start)
        }
        return +values.sort((a,b)=>a-b)[3].toFixed(1)
      }
      const mounted=el.grid.querySelectorAll('article').length
      const grid=await measure(()=>drawGrid())
      const search=await measure(n=>{el.q.value=n%2?'蓝调 画册':'画册';drawGrid(true)})
      const favorite=await measure(()=>act('star',el.grid.querySelector('[data-act=star]')))
      return {total:displays.length,mounted,medianMs:{grid,search,favorite}}
    })
    assert.equal(report.total,count)
    assert.deepEqual(errors,[])
    console.log(engine,JSON.stringify(report))
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
