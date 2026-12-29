// Included only in the smoke build. All inputs come from scripts/smoke.cjs.
;(async()=>{
  const signal=data=>window.__TAURI__.core.invoke('local',{req:{op:'smoke',data}})
  const check=(value,title)=>{if(!value)throw Error(title)}
  try{
    const testClipboard=await signal('READY')
    for(let n=0;n<280&&!window.refreshLibrary;n++)await new Promise(r=>setTimeout(r,50))
    for(let n=0;n<280&&!scanSignature&&!error;n++)await new Promise(r=>setTimeout(r,50))
    check(!error,error)
    check(profileID&&scanSignature&&standard,'Missing library')
    check(all.length===3&&groups.size===1,'Unexpected inventory '+all.length)
    const doc=all.find(a=>a.ext==='md'), visualFile=all.find(a=>a.ext==='svg')
    check(doc&&visualFile&&doc.title==='海上航线'&&doc.thread,'Missing session match')
    check(onWindows===/Win/.test(navigator.platform),'Wrong platform')
    check((await api('excerpt',{id:doc.id})).text.includes('海鸥'),'Text excerpt')
    check((await api('read',{id:doc.id})).text.includes('海鸥'),'Text indexing')
    check((await api('thumb',{id:visualFile.id})).startsWith('data:image/png'),'Static SVG preview')
    const contrast=onWindows?await signal('Contrast mode'):''
    if(contrast||prefs.draft==='保留旧版草稿'&&!prefs.previousOrder){
      if(contrast){
        check(testClipboard,'Contrast test requires hosted Windows')
        const probe=document.createElement('span')
        probe.style.backgroundColor='Canvas'
        document.body.append(probe)
        const color=getComputedStyle(probe).backgroundColor
        probe.remove()
        const level=Number(color.match(/\d+/)?.[0])
        await signal('WebView2 '+contrast+' Canvas '+color+' forced '+matchMedia('(forced-colors: active)').matches)
        check(matchMedia('(forced-colors: active)').matches,'WebView2 forced colors missing')
        check(contrast==='black'?level<64:level>191,'Unexpected contrast background '+color)
      }
      const layout=prefs.layout
      startSelection()
      pickFile(doc.id)
      for(const mode of ['grid','list']){
        await act(mode,$('[data-act='+mode+']'))
        const hits=$$('.hit')
        check(hits.length===3&&chosen.size===1&&$('.selectionCount').textContent.includes('已选 1 项'),'Selected count')
        for(const hit of hits){
          hit.focus()
          const tick=hit.querySelector('.tick svg')
          const selected=hit.dataset.id===doc.id
          check((hit.getAttribute('aria-pressed')==='true')===selected,'Pressed state')
          check((getComputedStyle(tick).visibility==='visible')===selected,'Misleading checkmark '+mode)
        }
        if(testClipboard){
          await copyChecked('copyChosen')
          check($('#toast').textContent.includes('已复制 1 项'),'Selected files clipboard '+mode)
        }
      }
      finishSelection()
      await act(layout,$('[data-act='+layout+']'))
      await flushWrites()
      await signal('Selection, focus and count verified in grid and list')
      if(contrast){await signal('PASS contrast '+contrast);return}
    }
    if(onWindows){
      await peekFile(doc.id)
      check(el.peek.open&&el.peek.textContent.includes('海鸥'),'Preview')
      closeTop()
      const canvas=document.createElement('canvas')
      canvas.width=1250;canvas.height=230
      const g=canvas.getContext('2d')
      g.fillStyle='#fff';g.fillRect(0,0,1250,230);g.fillStyle='#000';g.font='bold 92px Arial'
      g.fillText('SHIZUO 2026',55,149)
      const result=await recognizeLocal(canvas.toDataURL('image/png'))
      check(result.text.includes('2026'),'Offline OCR '+result.status)
      stopLocalOcr()
    }
    const old='保留旧版草稿'
    if(prefs.draft===old&&!prefs.previousOrder){
      check(prefs.note[doc.id]==='来自 1.2'&&prefs.tray[0]===doc.id,'1.2 state')
      check(starred(doc),'1.2 favorite')
      check(!conflicts.size&&!prefs.changes[doc.id],'Unexpected replacement or version change')
      if(!onWindows){
        await signal('Select All')
        for(let n=0;n<70&&chosen.size!==all.length;n++)await new Promise(r=>setTimeout(r,30))
        check(chosen.size===all.length,'macOS application menu')
        finishSelection()
      }
      if(testClipboard){
        await api('files',{ids:[visualFile.id,doc.id],revision:scanSignature})
        await api('text',{ids:[doc.id],text:'已验证本机复制',revision:scanSignature})
        await signal('Native clipboard roundtrip passed')
      }else await signal('Skipping system clipboard on a personal Windows machine')
      let blocked=false
      try{await api('files',{ids:[doc.id],revision:'expired'})}catch{blocked=true}
      check(blocked,'Unexpected stale write')
      toggle('tray',visualFile.id)
      showPanel('tray')
      namePlan(true)
      $('#planName').value='航线导出'
      await savePlan()
      showPanel('plans')
      await beginTransfer(0)
      check(!$('#includeNotes').checked,'Note export was not opt-in')
      await finishTransfer()
      check(panelKind==='plans','Could not export plan')
      await beginTransfer()
      check(transfer?.used.size===2&&$('#importTitle').value==='航线导出 (2)','Import suggestions')
      await finishTransfer()
      check(panelKind==='plans'&&prefs.plans.length===2,'Import save')
      check(prefs.plans[0].ids.join()===prefs.tray.join()&&prefs.plans[0].draft===old,'Import order and draft')
      check(prefs.note[doc.id]==='来自 1.2','Import overwrote a note')
      await signal('Native plan roundtrip passed')
      showPanel('tray')
      reorderTray(doc.id,1)
      check(!!prefs.previousOrder,'Reorder should need review')
      await signal('PASS create')
    }else if(prefs.draft===old){
      showPanel('tray')
      check(prefs.previousOrder.join()===[doc.id,visualFile.id].join()&&prefs.tray.join()===[visualFile.id,doc.id].join(),'Reopen lost pending order')
      check($('.orderDiff').textContent.includes('1 → 2')&&$('.footButtons [data-act=prompt]').disabled&&$('.footButtons [data-act=namePlan]').disabled,'Pending copy/save guard')
      $('#promptDetails').open=true
      const field=$('#draft')
      field.value=''
      field.dispatchEvent(new Event('input',{bubbles:true}))
      check(!prefs.previousOrder&&!$('.footButtons [data-act=prompt]').disabled&&!$('.footButtons [data-act=namePlan]').disabled,'Draft controls')
      check($('#prompt').textContent.startsWith('请接着'),'Old prompt still visible')
      await signal('PASS review')
    }else if(prefs.draft===''){
      check(!prefs.previousOrder&&prefs.tray[0]===visualFile.id&&prefs.tray[1]===doc.id,'Reopen cleared draft and reordered tray')
      showPanel('tray')
      changeTray([doc.id],'测试恢复')
      const field=document.querySelector('#draft')
      field.value='退出前最后一个字'
      field.dispatchEvent(new Event('input',{bubbles:true}))
      await signal('PASS erase')
    }else{
      check(prefs.draft==='退出前最后一个字','Exit lost the last edit')
      check(doc.name==='航线新稿.md'&&prefs.tray[0]===doc.id,'Rename relink')
      check(prefs.plans.length===2&&prefs.plans.every(plan=>plan.ids[0]===doc.id),'Relink imported plan')
      check(starred(doc)&&prefs.note[doc.id]==='来自 1.2','Favorite and note after rename')
      check(document.querySelector('#resume').offsetHeight>0,'Resume')
      await signal('PASS reopen')
    }
  }catch(e){
    await signal('FAIL '+String(e?.message||e).slice(0,180))
  }
})()
