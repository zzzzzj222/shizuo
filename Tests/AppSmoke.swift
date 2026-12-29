#if QA
import AppKit
import WebKit

// Exercise the packaged app and the real bridge twice without accessing the
// user's library, preference domain, system clipboard or external applications.
@MainActor func runQA(window:NSWindow,view:WKWebView,clipboard:NSPasteboard) {
    guard let pass = ProcessInfo.processInfo.environment["SHIZUO_TEST_PASS"],
          FileManager.default.homeDirectoryForCurrentUser.lastPathComponent == "shizuo-app-test-home",
          Bundle.main.bundleIdentifier?.hasPrefix("local.shizuo.tests.") == true,
          clipboard.name != .general
    else { print("Use bash Tests/app.sh with an isolated test home."); exit(2) }
    window.setContentSize(NSSize(width:1260,height:838))
    window.setFrameOrigin(NSPoint(x:-8000,y:-8000))
    window.orderBack(nil)
    Task { @MainActor in
        @MainActor func check(_ script: String) async throws {
            let result: Any? = try await withCheckedThrowingContinuation { continuation in
                view.callAsyncJavaScript(script,arguments:[:],in:nil,in:.page) {
                    continuation.resume(with:$0)
                }
            }
            if (result as? Bool) != true { print("FAIL",pass,result ?? "no result"); exit(1) }
        }
        do {
            var loaded = false
            for _ in 0..<150 {
                try await Task.sleep(nanoseconds:100_000_000)
                if let ready = try? await view.evaluateJavaScript("document.querySelector('.hit')!==null") as? Bool, ready {
                    loaded = true
                    break
                }
            }
            guard loaded else { print("FAIL",pass,"no library"); exit(1) }
            try await check("""
                if(all.length!==\(pass=="exitCheck" ? 4 : 3) || groups.size!==1 || standard) return 'unexpected library'
                const tile=document.querySelector('.hit'), previous=scanSignature
                await refreshLibrary(true)
                const result=await api('scan',{revision:previous})
                return result.unchanged===true && tile===document.querySelector('.hit')
                """)
            if pass=="exitCheck" {
                try await check("""
                    return prefs.draft==='退出前的最后一个字' && !!document.querySelector('#resume:not([hidden])')
                    """)
                print("PASS real termination flush, independent profile and last-session resume")
                for (name,dark) in [(NSAppearance.Name.darkAqua,true),(.aqua,false)] {
                    window.appearance = NSAppearance(named:name)
                    try await check("""
                        for(let i=0;i<50;i++){
                          const actual=matchMedia('(prefers-color-scheme: dark)').matches
                          const paper=getComputedStyle(document.documentElement).getPropertyValue('--paper').trim()
                          if(actual===\(dark) && paper===(actual?'#132021':'#fff'))return true
                          await new Promise(r=>setTimeout(r,50))
                        }
                        return 'appearance not applied'
                        """)
                }
                print("PASS native dark and light appearance changes")
            } else if pass=="create" {
                try await check("""
                    const note=all.find(a=>a.name==='手记.md')
                    if(!note?.identity || prefs.documents || prefs.plans.length) return 'fixture settings'
                    prefs.documents=true
                    await indexContent()
                    el.q.value='栈桥'
                    drawGrid(true)
                    if(displays.length!==1 || !document.querySelector('.meta mark') || document.querySelector('#unsafe')) return 'text search'
                    inspect(note.id)
                    const field=document.getElementById('note')
                    field.value='保留第一段'
                    field.dispatchEvent(new Event('input',{bubbles:true}))
                    await act('star')
                    await act('mark')
                    closeTop()
                    showPanel('tray')
                    document.getElementById('draft').value='换个结尾'
                    document.getElementById('draft').dispatchEvent(new Event('input',{bubbles:true}))
                    namePlan(true)
                    document.getElementById('planName').value='六月手记'
                    await savePlan()
                    return prefs.plans.length===1 && !JSON.stringify(prefs).includes('栈桥')
                    """)
                guard UserDefaults.standard.synchronize() else { print("FAIL preferences"); exit(1) }
            } else {
                try await check("""
                    const f=all.find(a=>a.name==='笔记.md')
                    if(!f || !starred(f) || !marked(f) || prefs.note[f.id]!=='保留第一段') return 'lost notes after rename'
                    if(prefs.plans[0]?.ids[0]!==f.id || prefs.draft!=='换个结尾')return 'lost plan'
                    const prompt=promptFor(tray())
                    if(!prompt.includes('笔记.md') || prompt.includes('手记.md')) return 'stale prompt'
                    await act('prompt')
                    prefs.documents=false
                    await indexContent()
                    if(foundText.size!==0) return 'text retained'
                    el.q.value=''
                    drawGrid(true)
                    startSelection()
                    for(const a of all.filter(visual))pickFile(a.id)
                    await compare('chosen')
                    if(!el.compare.open)return 'missing native previews'
                    setCompareMode(true)
                    swapCompare()
                    return document.querySelectorAll('.side img').length===2
                    """)
                guard let text = clipboard.string(forType:.string),
                      text.contains("笔记.md"), text.contains("保留第一段"), text.contains("换个结尾")
                else { print("FAIL",pass,"copied prompt"); exit(1) }
                try await check("closeTop();finishSelection();return !choosing")
                guard let edit = NSApp.mainMenu?.item(withTitle:"编辑")?.submenu,
                      let select = edit.items.first(where: { $0.keyEquivalent=="a" }),
                      let action = select.action, NSApp.sendAction(action,to:select.target,from:select)
                else { print("FAIL menu dispatch"); exit(1) }
                try await check("""
                    if(chosen.size!==3)return 'select all menu did not reach the library'
                    finishSelection()
                    el.q.focus()
                    if(window.editSelection('a'))return 'intercepted text editing'
                    el.q.blur()
                    const ids=['配色.svg','版式.svg'].map(name=>all.find(a=>a.name===name).id)
                    await api('files',{ids})
                    return true
                    """)
                let paths = clipboard.pasteboardItems?.compactMap { $0.string(forType:.fileURL).flatMap(URL.init(string:)) }
                guard let paths, paths.map(\.lastPathComponent) == ["配色.svg","版式.svg"],
                      try paths.allSatisfy({ !(try Data(contentsOf:$0)).isEmpty })
                else { print("FAIL",pass,"file order or unreadable file"); exit(1) }
                let changes = clipboard.changeCount
                let home=FileManager.default.homeDirectoryForCurrentUser
                let file=home.appendingPathComponent("LibraryFixture/2026-06-28/island/outputs/配色.svg")
                try FileManager.default.moveItem(at:file,to:home.appendingPathComponent("other.svg"))
                try await check("""
                    for(const op of ['files','text']){
                      try{await api(op,{ids:all.map(a=>a.id),text:'stale prompt'});return 'accepted missing file'}catch{}
                    }
                    return true
                    """)
                guard clipboard.changeCount == changes else { print("FAIL clipboard changed"); exit(1) }
                print("PASS isolated clipboard, ordered references and missing file protection")
                try FileManager.default.moveItem(at:home.appendingPathComponent("other.svg"),to:file)
                let directory=file.deletingLastPathComponent()
                let note=directory.appendingPathComponent("笔记.md")
                let original=directory.appendingPathComponent("原稿.md")
                try await check("""
                    const file=all.find(a=>a.name==='笔记.md')
                    inspect(file.id)
                    for(let i=0;i<80;i++){
                      if(document.querySelector('.excerpt')?.innerText.includes('海鸥'))return true
                      await new Promise(r=>setTimeout(r,40))
                    }
                    return 'old preview not loaded'
                    """)
                try FileManager.default.moveItem(at:note,to:original)
                try Data("同名的其他项目".utf8).write(to:note)
                try await check("""
                    const id=detailID
                    for(const op of ['files','text']){
                      try{await api(op,{ids:[id],text:'stale prompt'});return 'accepted replacement'}catch{}
                    }
                    await act('file')
                    if(!el.repair.open||!conflicts.has(id)||marked(get(id))||starred(get(id)))return 'replacement inherited original'
                    if(document.querySelector('#note').value)return 'note shown on replacement'
                    const moved=conflicts.get(id)
                    if(moved?.name!=='原稿.md')return 'missing original candidate'
                    resolveReference(id,moved.id)
                    if(get(detailID).name!=='原稿.md'||!marked(moved)||!starred(moved))return 'manual relink'
                    return prefs.note[moved.id]==='保留第一段'&&!prefs.note[id]&&prefs.plans[0].ids.includes(moved.id)
                    """)
                guard clipboard.changeCount == changes else { print("FAIL changed clipboard on conflict");exit(1) }
                try await check("""
                    await act('prompt')
                    return true
                    """)
                guard let repaired=clipboard.string(forType:.string),repaired.contains("原稿.md"),
                      !repaired.contains("笔记.md"),repaired.contains("保留第一段")
                else { print("FAIL relinked prompt");exit(1) }
                print("PASS same path replacement blocked for both copy operations; relink preserved note and plan")
                try await check("""
                    showPanel('tray')
                    const field=document.querySelector('#draft')
                    field.value='退出前的最后一个字'
                    field.dispatchEvent(new Event('input',{bubbles:true}))
                    return stored!==edited
                    """)
            }
            clipboard.releaseGlobally()
            print("PASS native WebKit",pass)
            NSApp.terminate(nil)
        } catch { print("FAIL",pass,error); exit(1) }
    }
}
#endif
