'use strict'

// Grid rows, filmstrip frames and tray rows have a uniform size in each layout.
// Keep the real scroll range, but only mount the visible slice and nearby rows.
class ItemWindow {
  static limit=96
  constructor(view, node, horizontal=false){
    this.view=view
    this.node=node
    this.horizontal=horizontal
    this.pos=horizontal?'scrollLeft':'scrollTop'
    this.length=horizontal?'clientWidth':'clientHeight'
    this.scroll=()=>this.paint(view[this.pos])
    view.addEventListener('scroll',this.scroll,{passive:true})
    this.resize=new ResizeObserver(()=>{
      if(!this.count||!node.isConnected)return
      const index=this.topIndex(), pitch=this.pitch, cols=this.cols
      this.measure()
      if(pitch!==this.pitch||cols!==this.cols)this.jump(index)
      else this.scroll()
    })
    this.resize.observe(view)
  }
  dispose(){
    this.resize.disconnect()
    this.view.removeEventListener('scroll',this.scroll)
    this.node.querySelectorAll('[data-preview]').forEach(stopPreview)
  }
  reset(count,draw,position=0){
    this.node.querySelectorAll('[data-preview]').forEach(stopPreview)
    this.count=count
    this.draw=draw
    this.virtual=count>ItemWindow.limit
    this.node.style.removeProperty('--before')
    this.node.style.removeProperty('--after')
    this.from=0
    this.to=this.virtual?1:count
    this.node.innerHTML=this.html(0,this.to)
    if(count)this.measure()
    this.paint(position)
    this.view[this.pos]=position
    observe(this.node)
  }
  html(start,end){
    let result=''
    for(let i=start;i<end;i++)result+=this.draw(i)
    return result
  }
  measure(){
    const css=getComputedStyle(this.node)
    this.cols=css.display==='grid'?css.gridTemplateColumns.split(' ').length:1
    const item=getComputedStyle(this.node.firstElementChild)
    this.gap=parseFloat(this.horizontal?css.columnGap:css.rowGap)||0
    this.pitch=parseFloat(this.horizontal?item.width:item.height)+this.gap
    this.start=parseFloat(this.horizontal?css.paddingLeft:css.paddingTop)-(parseFloat(this.node.style.getPropertyValue('--before'))||0)
  }
  topIndex(){
    return Math.max(0,Math.floor((this.view[this.pos]-this.start)/this.pitch))*this.cols
  }
  jump(index){
    if(!this.count)return
    const position=index>0?this.start+Math.floor(index/this.cols)*this.pitch:0
    this.paint(position)
    this.view[this.pos]=position
  }
  reveal(index,center=false){
    if(index<0||index>=this.count)return
    const start=Math.floor(index/this.cols)*this.pitch+this.start
    const end=start+this.pitch-this.gap
    const span=this.view[this.length], pos=this.view[this.pos]
    if(start<pos+4||end>pos+span-4){
      const next=center?(start+end-span)/2:start<pos?start-10:end-span+10
      this.paint(next)
      this.view[this.pos]=next
    }
    return this.node.children[index-this.from]
  }
  paint(position){
    if(!this.virtual || !this.pitch)return
    const span=this.view[this.length], rows=Math.ceil(this.count/this.cols)
    const buffer=Math.max(3,Math.ceil(span*.75/this.pitch))
    const offset=Math.min(rows*this.pitch-span,Math.max(0,position-this.start))
    const first=Math.max(0,Math.floor(offset/this.pitch)-buffer)
    const last=Math.min(rows,Math.ceil((offset+span)/this.pitch)+buffer)
    const from=first*this.cols, to=Math.min(this.count,last*this.cols)
    const above=first*this.pitch, below=(rows-last)*this.pitch
    if(from===this.from && to===this.to && above===this.above && below===this.below)return
    // Reuse overlapping tiles, especially decoded previews and keyboard focus.
    const discard=node=>{
      node.querySelectorAll('[data-preview]').forEach(stopPreview)
      node.remove()
    }
    while(this.from<from && this.from<this.to){discard(this.node.firstElementChild);this.from++}
    while(this.to>to && this.to>this.from){discard(this.node.lastElementChild);this.to--}
    if(this.from>from)this.node.insertAdjacentHTML('afterbegin',this.html(from,Math.min(to,this.from)))
    if(this.to<to)this.node.insertAdjacentHTML('beforeend',this.html(Math.max(from,this.to),to))
    this.from=from
    this.to=to
    this.above=above
    this.below=below
    this.node.style.setProperty('--before',above+'px')
    this.node.style.setProperty('--after',below+'px')
    observe(this.node)
  }
}
