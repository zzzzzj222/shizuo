'use strict'

// Keep native work close to the visible area. Web posters are serialized by
// the native renderer. A dedicated detail slot prevents slow cards blocking it.
const previewSlots={card:3,web:1,large:1}
const pendingPreviews=new Set()
const cache=new Map()
const maxCacheLength=32*1024*1024
let cacheLength=0
const previewKey=(a,large)=>[a.id,a.identity,a.modified,a.bytes,large].join('_')

function clearPreviews(){
  pendingPreviews.clear()
  cache.clear()
  cacheLength=0
}
function trimCache(){
  while(cache.size>160||cacheLength>maxCacheLength){
    const key=cache.keys().next().value
    cacheLength-=cache.get(key).length
    cache.delete(key)
  }
}
function thumbnail(a,large=false){
  const key=previewKey(a,large)
  const existing=cache.get(key)
  if(existing){
    cache.delete(key)
    cache.set(key,existing)
    return existing.promise
  }
  const entry={length:0}
  entry.promise=api('thumb',{id:a.id,large}).then(src=>{
    if(cache.get(key)===entry){
      entry.length=src.length
      cacheLength+=entry.length
      trimCache()
    }
    return src
  }).catch(()=>{
    if(cache.get(key)===entry)cache.delete(key)
    return ''
  })
  cache.set(key,entry)
  trimCache()
  return entry.promise
}
async function populate(node,a){
  const big=node.classList.contains('large')
  const active=()=>node.isConnected&&node.dataset.preview===a.id
  const show=async src=>{
    if(!src||!active())return
    const img=new Image()
    img.alt=''
    img.draggable=false
    img.src=src
    try{await img.decode()}catch{return}
    if(active())node.replaceChildren(img)
  }
  const small=big&&cache.get(previewKey(a,false))
  const preview=thumbnail(a,big)
  if(small)await show(await small.promise)
  await show(await preview)
  if(!active())return
  if(big && a.kind==='web' && !node.querySelector('img')){
    const flag=node.parentElement?.querySelector('.flag')
    if(flag)flag.textContent='用浏览器查看交互效果'
  }
  node.classList.add('loaded')
}
function stopPreview(node){
  pendingPreviews.delete(node)
  observer.unobserve(node)
}
function runPreviews(){
  for(const node of pendingPreviews){
    const a=get(node.dataset.preview)
    if(!a||!node.isConnected){stopPreview(node);continue}
    const slot=node.classList.contains('large')?'large':a.kind==='web'?'web':'card'
    if(!previewSlots[slot])continue
    stopPreview(node)
    previewSlots[slot]--
    node.dataset.started='1'
    populate(node,a).finally(()=>{
      previewSlots[slot]++
      runPreviews()
    })
  }
}
const observer=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(isIntersecting&&target.isConnected&&!target.dataset.started)pendingPreviews.add(target)
    else pendingPreviews.delete(target)
  }
  runPreviews()
},{rootMargin:'300px'})
function observe(node){
  node.querySelectorAll('[data-preview]:not([data-started])').forEach(n=>observer.observe(n))
}
