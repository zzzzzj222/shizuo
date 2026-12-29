import AppKit
import WebKit
import Quartz

/// Keep file selection shortcuts separate from native text editing. Both the
/// Swift compatibility host and the Tauri window use this same menu.
@MainActor
final class MacCommands: NSResponder, @preconcurrency QLPreviewPanelDataSource, QLPreviewPanelDelegate {
    static let shared = MacCommands()
    private weak var view: WKWebView?
    private var current: NSURL?

    func attach(to view: WKWebView) {
        self.view = view
        if view.nextResponder !== self {
            nextResponder = view.nextResponder
            view.nextResponder = self
        }
        installMenus()
    }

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
        guard let view, let panel = QLPreviewPanel.shared() else { return }
        if panel.isVisible, current == url as NSURL {
            panel.orderOut(nil)
        } else {
            view.window?.makeFirstResponder(view)
            current = url as NSURL
            panel.makeKeyAndOrderFront(nil)
            panel.updateController()
            panel.reloadData()
        }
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
    @objc private func settings() { view?.evaluateJavaScript("window.command?.('settings')") }
    @objc private func shortcut(_ item: NSMenuItem) {
        view?.evaluateJavaScript("window.command?.('\(item.keyEquivalent)')")
    }
    @objc private func editSelection(_ item: NSMenuItem) {
        let native = Selector(item.keyEquivalent == "a" ? "selectAll:" : "copy:")
        guard let view, let window = view.window, window.attachedSheet == nil, NSApp.keyWindow == nil || NSApp.keyWindow === window else {
            NSApp.sendAction(native,to:nil,from:item)
            return
        }
        view.evaluateJavaScript("window.editSelection?.('\(item.keyEquivalent)')") { result,_ in
            if result as? Bool != true { NSApp.sendAction(native,to:nil,from:item) }
        }
    }
}
