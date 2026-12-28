const {newBrowser,fakePage,files}=require('./fixture.cjs')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await newBrowser("webkit")
 try{
  const {page}=await fakePage(browser,{files:files.slice(0,3)})
  await page.locator('.hit').click()
  await page.locator('[data-act="pair"]').click()
  await page.waitForSelector('#wipe')
  await page.keyboard.press('ArrowRight')
  const state=await page.evaluate(()=>[document.getElementById('wipe').matches(':focus-visible'),getComputedStyle(document.querySelector('.line span')).outline,document.querySelector('#wipe').value])
  assert.match(state[1],/^[1-9]\d*(?:\.\d+)?px solid /)
  await page.screenshot({path:'key-compare.png'})
  assert.equal(state[0],true);assert.equal(state[2],'51')
  console.log('PASS: keyboard focus and wipe position')
 }finally {await browser.close()}
})()
