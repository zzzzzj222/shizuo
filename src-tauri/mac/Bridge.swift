import AppKit
import Foundation
import WebKit

@MainActor
@_cdecl("shizuo_attach")
func attach(_ pointer: UnsafeMutableRawPointer) {
    // Tauri lends the WKWebView pointer only on the main thread.
    let view = Unmanaged<WKWebView>.fromOpaque(pointer).takeUnretainedValue()
    view.allowsLinkPreview = false
    view.allowsMagnification = false
    view.underPageBackgroundColor = .windowBackgroundColor
    MacCommands.shared.attach(to: view)
}

@_cdecl("shizuo_quick_look")
func quickLook(_ path: UnsafePointer<CChar>) {
    let url = URL(fileURLWithPath: String(cString: path))
    DispatchQueue.main.async { MacCommands.shared.glance(url) }
}

#if ISOLATED_SMOKE
@_cdecl("shizuo_test_menu")
func testMenu() {
    DispatchQueue.main.async {
        guard let menu = NSApp.mainMenu?.item(withTitle: "编辑")?.submenu,
              let item = menu.item(withTitle: "全选") else { return }
        menu.performActionForItem(at: menu.index(of: item))
    }
}
#endif

// 1.2 standardized the library key with Foundation, but hashed each file's
// enumerated path verbatim. /private/var and /var expose the distinction.
@_cdecl("shizuo_profile_tag")
func profileTag(_ path: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    autoreleasepool {
        strdup(URL(fileURLWithPath: String(cString: path), isDirectory: true).standardizedFileURL.path)
    }
}

// Keep the same native resource identifiers and date conversion as 1.2. A
// difference in either would make the upgrade resemble a same-name replacement.
@_cdecl("shizuo_metadata")
func metadata(_ raw: UnsafePointer<CChar>, _ root: UnsafePointer<CChar>,
              _ seconds: UnsafeMutablePointer<Double>, _ size: UnsafeMutablePointer<Int64>,
              _ local: UnsafeMutablePointer<Bool>) -> UnsafeMutablePointer<CChar>? {
    autoreleasepool {
        let url = URL(fileURLWithPath: String(cString: raw))
        guard let v = Library.values(url), let stamp = v.contentModificationDate,
              v.isRegularFile == true || v.isDirectory == true else { return nil }
        seconds.pointee = stamp.timeIntervalSince1970
        size.pointee = v.isDirectory == true ? -1 : Int64(v.fileSize ?? 0)
        let cloud = try? url.resourceValues(forKeys: [.ubiquitousItemDownloadingStatusKey])
        local.pointee = v.volumeIsLocal == true && cloud?.ubiquitousItemDownloadingStatus != .notDownloaded
        return strdup(Library.identity(v, root: String(cString: root)) ?? "")
    }
}

@_cdecl("shizuo_preview")
func preview(_ path: UnsafePointer<CChar>, _ edge: Int32) -> UnsafeMutablePointer<CChar>? {
    autoreleasepool {
        let url = URL(fileURLWithPath: String(cString: path))
        guard let image = Preview.render(url, edge: Int(edge)) else { return nil }
        return strdup(image)
    }
}

@_cdecl("shizuo_read")
func readAsset(_ path: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    autoreleasepool {
        let result = Lettering.inspect(URL(fileURLWithPath: String(cString: path)))
        let json = try? JSONSerialization.data(withJSONObject: ["status":result.status,"text":result.text])
        return json.flatMap { strdup(String(decoding:$0,as:UTF8.self)) }
    }
}

@_cdecl("shizuo_legacy")
func legacy(_ key: UnsafePointer<CChar>) -> UnsafeMutablePointer<CChar>? {
    #if ISOLATED_SMOKE
    return nil
    #else
    // Read only. Never discard or rewrite the old global preference domain.
    return UserDefaults(suiteName:"local.shizuo.mac")?.string(forKey:String(cString:key)).flatMap { strdup($0) }
    #endif
}

#if ISOLATED_SMOKE
private let board = NSPasteboard.withUniqueName()
#else
private var board: NSPasteboard { .general }
#endif

@_cdecl("shizuo_clipboard_version")
func clipboardVersion() -> Int64 { Int64(board.changeCount) }

@_cdecl("shizuo_copy")
func copyToBoard(_ expected: Int64, _ input: UnsafePointer<CChar>, _ files: Bool) -> Bool {
    autoreleasepool {
        let text = String(cString:input)
        if files {
            guard let paths = try? JSONDecoder().decode([String].self,from: Data(text.utf8)),
                  !paths.isEmpty else { return false }
            let urls = paths.map { URL(fileURLWithPath:$0) as NSURL }
            guard clipboardVersion() == expected else { return false }
            board.clearContents()
            guard board.writeObjects(urls) else { return false }
            #if ISOLATED_SMOKE
            let actual = board.pasteboardItems?.compactMap { $0.string(forType:.fileURL).flatMap(URL.init(string:))?.path }
            return actual == paths
            #else
            return true
            #endif
        }
        guard clipboardVersion() == expected else { return false }
        board.clearContents()
        guard board.setString(text,forType:.string) else { return false }
        #if ISOLATED_SMOKE
        return board.string(forType:.string) == text
        #else
        return true
        #endif
    }
}

@_cdecl("shizuo_free")
func releaseString(_ value: UnsafeMutablePointer<CChar>) { free(value) }
