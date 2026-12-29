import Cocoa
import WebKit
import Quartz

private let builtin = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Documents/Codex", isDirectory: true)
private typealias Reply = (Any?, String?) -> Void

@MainActor
final class Viewer: WKWebView, @preconcurrency QLPreviewPanelDataSource, QLPreviewPanelDelegate {
    var current: NSURL?
    override func acceptsPreviewPanelControl(_ panel: QLPreviewPanel!) -> Bool { true }
    override func beginPreviewPanelControl(_ panel: QLPreviewPanel!) {
        panel.dataSource = self
        panel.delegate = self
    }
    override func endPreviewPanelControl(_ panel: QLPreviewPanel!) {
        panel.dataSource = nil
        panel.delegate = nil
    }
    func numberOfPreviewItems(in panel: QLPreviewPanel!) -> Int { current == nil ? 0 : 1 }
    func previewPanel(_ panel: QLPreviewPanel!, previewItemAt index: Int) -> QLPreviewItem! { current }
    func glance(_ url: URL) {
        guard let panel = QLPreviewPanel.shared() else { return }
        if panel.isVisible, current == url as NSURL {
            panel.orderOut(nil)
        } else {
            window?.makeFirstResponder(self)
            current = url as NSURL
            panel.makeKeyAndOrderFront(nil)
            panel.reloadData()
        }
    }
    override func willOpenMenu(_ menu: NSMenu, with event: NSEvent) {
        super.willOpenMenu(menu, with: event)
        menu.items.filter { $0.identifier?.rawValue.contains("Reload") == true }.forEach(menu.removeItem)
    }
}

@MainActor
final class App: NSObject, NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandlerWithReply, WKNavigationDelegate {
    private var window: NSWindow!
    private var view: Viewer!
    private let poster = Poster()
    private let reader = DispatchQueue(label:"local.shizuo.vision",qos:.utility)
    private let thumbs: OperationQueue = {
        let q = OperationQueue()
        q.qualityOfService = .userInitiated
        q.maxConcurrentOperationCount = 3
        return q
    }()
    private var byID = [String:Artifact]()
    private var snapshot: LibrarySnapshot?
    private var copySequence = 0
    #if QA
    private let clipboard = NSPasteboard.withUniqueName()
    #else
    private var clipboard: NSPasteboard { .general }
    #endif
    private let prefs = UserDefaults.standard
    private let profiles = Profiles()
    private let storage = DispatchQueue(label:"local.shizuo.records",qos:.userInitiated)
    private var terminating = false
    private var root: URL {
        if let path = prefs.string(forKey: "sourcePath") { return URL(fileURLWithPath: path, isDirectory: true) }
        return builtin
    }
    private var entry: URL { Bundle.main.resourceURL!.appendingPathComponent("UI/index.html") }
    private var generation = 0
    private var lastCheck = Date.distantPast
    private var ready = false
    private var hadFocus = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenus()
        let setup = WKWebViewConfiguration()
        setup.websiteDataStore = .nonPersistent()
        setup.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "local")
        view = Viewer(frame: .zero, configuration: setup)
        view.navigationDelegate = self
        view.allowsLinkPreview = false
        view.allowsMagnification = false
        view.underPageBackgroundColor = .windowBackgroundColor
        let visible = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1440,height:900)
        let size = NSSize(width:min(1260,visible.width-48), height:min(838,visible.height-50))
        window = NSWindow(contentRect: NSRect(origin:.zero,size:size), styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView], backing:.buffered, defer:false)
        window.title = "拾作"
        window.titlebarAppearsTransparent = true
        window.titleVisibility = .hidden
        window.titlebarSeparatorStyle = .none
        window.backgroundColor = .windowBackgroundColor
        window.isReleasedWhenClosed = false
        window.contentMinSize = NSSize(width: 790, height: 535)
        window.contentView = view
        window.delegate = self
        window.center()
        #if QA
        runQA(window: window, view: view, clipboard: clipboard)
        #else
        window.setFrameAutosaveName("ShizuoWindow")
        window.makeKeyAndOrderFront(nil)
        NSApp.activate(ignoringOtherApps:true)
        #endif
        view.loadFileURL(entry, allowingReadAccessTo:entry.deletingLastPathComponent())
        Timer.scheduledTimer(withTimeInterval: 35, repeats:true) { [weak self] _ in
            Task { @MainActor in self?.check() }
        }
    }

    private func check() {
        if ready && window.isKeyWindow && Date().timeIntervalSince(lastCheck) > 4 {
            view.evaluateJavaScript("window.refreshLibrary?.(true)")
        }
    }
    func windowDidBecomeKey(_ notification: Notification) {
        if hadFocus { check() }
        hadFocus = true
    }
    // The WebView coalesces keystrokes. Keep the window alive until its final
    // write has completed, including when the red close button was used.
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard ready else { return .terminateNow }
        if terminating { return .terminateLater }
        terminating = true
        view.callAsyncJavaScript("return await window.finishWriting?.()", arguments:[:], in:nil, in:.page) { result in
            self.terminating = false
            if case .success(let ok) = result, ok as? Bool == true {
                sender.reply(toApplicationShouldTerminate:true)
                return
            }
            let alert = NSAlert()
            alert.messageText = "还有本地记录未保存"
            alert.informativeText = "可以返回拾作重试或复制文字。如果直接退出，本次未保存的修改会丢失。"
            alert.addButton(withTitle:"返回拾作")
            alert.addButton(withTitle:"放弃未保存的修改并退出")
            sender.reply(toApplicationShouldTerminate:alert.runModal() == .alertSecondButtonReturn)
        }
        return .terminateLater
    }
    func applicationWillResignActive(_ notification: Notification) {
        if ready && !terminating { view.evaluateJavaScript("void window.finishWriting?.()") }
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        ready = false
        webView.loadFileURL(entry, allowingReadAccessTo:entry.deletingLastPathComponent())
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        decisionHandler(navigationAction.targetFrame?.isMainFrame == true && navigationAction.request.url?.standardizedFileURL == entry.standardizedFileURL ? .allow : .cancel)
    }
    private func installMenus() {
        let bar = NSMenu()
        func submenu(_ name:String) -> NSMenu {
            let menu = NSMenu(title:name)
            bar.addItem(withTitle:name, action:nil, keyEquivalent:"").submenu = menu
            return menu
        }
        let app = submenu("拾作")
        app.addItem(withTitle:"关于拾作", action:#selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent:"")
        app.addItem(.separator())
        app.addItem(withTitle:"资料库设置…", action:#selector(settings), keyEquivalent:",").target = self
        app.addItem(.separator())
        app.addItem(withTitle:"隐藏拾作", action:#selector(NSApplication.hide(_:)), keyEquivalent:"h")
        app.addItem(withTitle:"退出拾作", action:#selector(NSApplication.terminate(_:)), keyEquivalent:"q")
        let edit = submenu("编辑")
        for (label, action, key) in [("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")] {
            let item = edit.addItem(withTitle:label,action:Selector(action),keyEquivalent:key)
            if key == "a" || key == "c" {
                item.target = self
                item.action = #selector(editSelection(_:))
            }
        }
        let display = submenu("查看")
        for (label, key) in [("搜索","f"),("刷新资料库","r"),("打开续作台","j"),("键盘快捷键","/")] {
            display.addItem(withTitle: label, action:#selector(shortcut(_:)), keyEquivalent:key).target = self
        }
        let menu = submenu("窗口")
        menu.addItem(withTitle:"最小化", action:#selector(NSWindow.performMiniaturize(_:)), keyEquivalent:"m")
        menu.addItem(withTitle:"缩放", action:#selector(NSWindow.performZoom(_:)), keyEquivalent:"")
        menu.addItem(withTitle:"进入全屏幕", action:#selector(NSWindow.toggleFullScreen(_:)), keyEquivalent:"f").keyEquivalentModifierMask = [.command,.control]
        menu.addItem(withTitle:"关闭窗口", action:#selector(NSWindow.performClose(_:)), keyEquivalent:"w")
        NSApp.windowsMenu = menu
        NSApp.mainMenu = bar
    }
    @objc private func settings() { view.evaluateJavaScript("window.command?.('settings')") }
    @objc private func shortcut(_ item: NSMenuItem) {
        view.evaluateJavaScript("window.command?.('\(item.keyEquivalent)')")
    }
    @objc private func editSelection(_ item: NSMenuItem) {
        let native = Selector(item.keyEquivalent == "a" ? "selectAll:" : "copy:")
        guard window.attachedSheet == nil, NSApp.keyWindow == nil || NSApp.keyWindow === window else {
            NSApp.sendAction(native,to:nil,from:item)
            return
        }
        view.evaluateJavaScript("window.editSelection?.('\(item.keyEquivalent)')") { result,_ in
            if result as? Bool != true { NSApp.sendAction(native,to:nil,from:item) }
        }
    }

    private func scan(revision: String?, scope: Library.Scope, reply: @escaping Reply) {
        generation += 1
        let epoch = generation, directory = root, previous = snapshot
        lastCheck = Date()
        DispatchQueue.global(qos:.userInitiated).async {
            do {
                let list = try Library.scan(root: directory, scope: scope)
                if previous?.matches(root: directory, items: list, revision: revision) == true {
                    DispatchQueue.main.async {
                        guard self.generation == epoch, self.root == directory else { reply(nil,"已切换资料库"); return }
                        reply(["unchanged":true],nil)
                    }
                    return
                }
                let next = LibrarySnapshot(root: directory, items: list)
                let data = try JSONEncoder().encode(list)
                let json = String(decoding:data, as:UTF8.self)
                let records = Dictionary(list.map { ($0.id,$0) }, uniquingKeysWith: { first,_ in first })
                DispatchQueue.main.async {
                    guard self.generation == epoch, self.root == directory else { reply(nil,"已切换资料库"); return }
                    self.byID = records
                    self.snapshot = next
                    reply(["path":directory.path, "isDefault":directory.path == builtin.path,
                           "items":json, "revision":next.revision],nil)
                }
            } catch {
                DispatchQueue.main.async { reply(nil,"无法读取文件夹。请在资料库设置中重新选择，或允许拾作访问“文稿”。") }
            }
        }
    }
    private nonisolated static func url(for a:Artifact) -> URL? {
        let url = URL(fileURLWithPath:a.path, isDirectory:a.folder)
        guard url.resolvingSymlinksInPath().standardizedFileURL.path == url.standardizedFileURL.path,
              let meta = try? url.resourceValues(forKeys:[.isRegularFileKey,.isDirectoryKey,.isSymbolicLinkKey,.isAliasFileKey,.isPackageKey]),
              meta.isSymbolicLink != true, meta.isAliasFile != true, meta.isPackage != true,
              a.folder ? meta.isDirectory == true : meta.isRegularFile == true else { return nil }
        return url
    }
    // Large selections can involve thousands of filesystem checks. Leave the
    // main thread available, and only replace the clipboard for a complete set.
    private func copy(ids: [String], text: String?, reply: @escaping Reply) {
        guard !ids.isEmpty else { reply(nil,"请先选择文件"); return }
        copySequence += 1
        let request = copySequence, previous = clipboard.changeCount
        let records = byID, revision = snapshot?.revision, directory = root
        guard snapshot?.root == directory else { reply(nil,"资料库已变动，请刷新后再试"); return }
        DispatchQueue.global(qos:.userInitiated).async {
            let urls = ids.compactMap { records[$0] }.compactMap { item -> URL? in
                guard let url = Self.url(for:item), Library.isCurrent(item,root:directory) else { return nil }
                return url
            }
            DispatchQueue.main.async {
                guard request == self.copySequence else { reply(nil,"已取消上次复制"); return }
                guard directory == self.root, revision == self.snapshot?.revision, urls.count == ids.count
                else { reply(nil,"文件已变动，已保留剪贴板，请核对后再复制"); return }
                let board = self.clipboard
                guard previous == board.changeCount else { reply(nil,"剪贴板内容已更新，请重新复制"); return }
                board.clearContents()
                let copied = text.map { board.setString($0,forType:.string) } ?? board.writeObjects(urls.map { $0 as NSURL })
                if copied { reply(true,nil) } else { reply(nil,"无法写入剪贴板"); return }
            }
        }
    }
    private func preview(_ file: Artifact, url:URL, large: Bool, reply:@escaping Reply) {
        let edge = large ? 1900 : 680
        if file.kind == "web" {
            poster.render(url,edge:edge) { value in reply(value ?? "",nil) }
        } else if ["image","video","design"].contains(file.kind) || file.ext == "pdf" {
            thumbs.addOperation {
                let value = autoreleasepool { Preview.render(url, edge:edge) ?? "" }
                DispatchQueue.main.async { reply(value,nil) }
            }
        } else { reply("",nil) }
    }

    private func loadProfile(_ directory: URL, select: Bool, reply: @escaping Reply) {
        let previous = root, profiles = self.profiles
        storage.async {
            let value = try? profiles.load(directory)
            DispatchQueue.main.async {
                // Never leave a previously usable library pointing at an unreadable profile.
                guard let value, previous == self.root else {
                    reply(nil,"无法读取本地记录，请检查权限后重新打开拾作")
                    return
                }
                if select && directory != previous {
                    if directory.path == builtin.path { self.prefs.removeObject(forKey:"sourcePath") }
                    else { self.prefs.set(directory.path,forKey:"sourcePath") }
                    self.generation += 1
                    self.copySequence += 1
                    self.byID.removeAll()
                    self.snapshot = nil
                }
                self.ready = true
                reply(["prefs":value, "profile":profiles.key(directory), "path":directory.path,
                       "limit":Profiles.limit, "isDefault":directory.path==builtin.path],nil)
            }
        }
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler reply: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame,
              message.frameInfo.request.url?.standardizedFileURL == entry.standardizedFileURL,
              let req = message.body as? [String:Any], let op = req["op"] as? String
        else { reply(nil,"无法识别此操作"); return }
        if ["files","text"].contains(op), let expected = req["revision"] as? String,
           expected != snapshot?.revision {
            reply(nil,"文件已变动，已保留剪贴板，请核对后再复制")
            return
        }
        switch op {
        case "load":
            loadProfile(root,select:false,reply:reply)
        case "save":
            let directory = root, profiles = self.profiles
            guard let data = req["data"] as? String, data.utf8.count < Profiles.limit,
                  req["profile"] as? String == profiles.key(directory) else { reply(nil,"记录过大或已切换资料库"); return }
            storage.async {
                do {
                    try profiles.save(data,root:directory)
                    // AppKit can enter its termination loop while a save is in
                    // flight. The main dispatch queue need not drain in that mode.
                    RunLoop.main.perform(inModes:[.common,.modalPanel]) { reply(true,nil) }
                } catch {
                    RunLoop.main.perform(inModes:[.common,.modalPanel]) { reply(nil,"写入失败，请检查本机存储空间和权限") }
                }
            }
        case "copyDraft":
            guard let text = req["text"] as? String, !text.isEmpty else { reply(nil,"没有可以复制的文字"); return }
            clipboard.clearContents()
            if clipboard.setString(text,forType:.string) { reply(true,nil) } else { reply(nil,"无法写入剪贴板") }
        case "scan":
            let scope = Library.Scope(rawValue:req["scope"] as? String ?? "") ?? .both
            scan(revision:req["revision"] as? String,scope:scope,reply:reply)
        case "source":
            if req["reset"] as? Bool == true {
                loadProfile(builtin,select:true,reply:reply)
            } else {
                let panel = NSOpenPanel()
                panel.canChooseFiles = false
                panel.canChooseDirectories = true
                panel.allowsMultipleSelection = false
                panel.prompt = "使用此文件夹"
                panel.message = "每个资料库分别保存收藏、备注、续作方案和搜索设置。切换不会改动原文件。"
                panel.beginSheetModal(for:window) { result in
                    guard result == .OK, let url = panel.url else { reply(false,nil); return }
                    self.loadProfile(url.resolvingSymlinksInPath(),select:true,reply:reply)
                }
            }
        case "text":
            guard let text = req["text"] as? String, !text.isEmpty else { reply(nil,"没有可以复制的内容"); return }
            copy(ids:req["ids"] as? [String] ?? [],text:text,reply:reply)
        case "files":
            copy(ids:req["ids"] as? [String] ?? [],text:nil,reply:reply)
        case "drag":
            if let event = NSApp.currentEvent, event.type == .leftMouseDown || event.type == .leftMouseDragged { window.performDrag(with:event) }
            reply(true,nil)
        default:
            guard snapshot?.root == root, let id = req["id"] as? String, let file = byID[id], let link = Self.url(for:file) else { reply(nil,"找不到原文件，请刷新资料库"); return }
            switch op {
            case "excerpt":
                guard file.kind == "doc" || file.kind == "code" else { reply(nil,"不支持该格式"); return }
                DispatchQueue.global(qos:.userInitiated).async {
                    let result = Lettering.excerpt(link)
                    let response:[String:Any] = ["text":result.text,"cut":result.cut]
                    DispatchQueue.main.async { reply(response,nil) }
                }
            case "read":
                reader.async {
                    let reading = Lettering.inspect(link)
                    DispatchQueue.main.async { reply(["text":reading.text,"status":reading.status],nil) }
                }
            case "thumb": preview(file,url:link, large:req["large"] as? Bool == true, reply:reply)
            case "finder": NSWorkspace.shared.activateFileViewerSelecting([link]); reply(true,nil)
            case "quick": view.glance(link); reply(true,nil)
            case "open":
                let permitted = ["image","doc","video","web","audio","design","folder"].contains(file.kind)
                if permitted && (file.folder || !FileManager.default.isExecutableFile(atPath:link.path)) {
                    if NSWorkspace.shared.open(link) { reply("opened",nil) } else { reply(nil,"没有可用的应用，请在访达中选择打开方式"); return }
                } else {
                    NSWorkspace.shared.activateFileViewerSelecting([link])
                    reply("revealed",nil)
                }
            case "thread":
                guard UUID(uuidString:file.thread) != nil, let deep = URL(string:"codex://threads/" + file.thread),
                      let client = NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.openai.codex")
                else { reply(nil,"未找到 Codex。请复制作品标题，在 Codex 中搜索。"); return }
                NSWorkspace.shared.open([deep],withApplicationAt:client,configuration:.init()) { _,error in
                    if error != nil { reply(nil,"跳转失败，请在 Codex 中搜索作品标题") } else { reply(true,nil) }
                }
            default: reply(nil,"未知操作")
            }
        }
    }
}

MainActor.assumeIsolated {
let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
#if QA
app.setActivationPolicy(.accessory)
#else
app.setActivationPolicy(.regular)
#endif
withExtendedLifetime(delegate) { app.run() }
}
