import Foundation
import CryptoKit

struct Artifact: Codable, Equatable {
    let id: String
    let identity: String?
    let path: String
    let name: String
    let project: String
    let title: String
    let page: String
    let day: String
    let thread: String
    let modified: Double
    let bytes: Int64
    let ext: String
    let kind: String
    let folder: Bool
}

// Compare the actual records. JSONEncoder may reorder keys even for equal values.
struct LibrarySnapshot {
    let root: URL
    let items: [Artifact]
    let revision = UUID().uuidString

    func matches(root: URL, items: [Artifact], revision: String?) -> Bool {
        revision == self.revision && root == self.root && items == self.items
    }
}

struct Library {
    private static let fm = FileManager.default
    private static let keys: Set<URLResourceKey> = [
        .isDirectoryKey, .isRegularFileKey, .isSymbolicLinkKey, .isAliasFileKey,
        .isPackageKey, .isHiddenKey, .contentModificationDateKey, .fileSizeKey,
        .volumeUUIDStringKey, .volumeIsLocalKey, .fileIdentifierKey, .creationDateKey, .linkCountKey
    ]
    private static let dayPattern = #"^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$"#
    private static let distribution = try! NSRegularExpression(
        pattern: #"^(?:拾作源码(?:\.zip)?|拾作-[0-9]+\.[0-9]+(?:\.[0-9]+)?-(?:验收|复评)(?:\.zip)?|(?:拾作|shizuo)(?:-v?[0-9]+\.[0-9]+(?:\.[0-9]+)?)?-(?:windows-x64(?:-setup\.exe|\.msi|\.zip)|macos-arm64\.zip)|拾作_[0-9]+\.[0-9]+\.[0-9]+_x64(?:-setup\.exe|(?:_[a-z-]+)?\.msi))$"#
    )
    private static let sensitive = try! NSRegularExpression(
        pattern: #"(^|[._ -])(id_(rsa|dsa|ecdsa|ed25519)|passwords?|passwds?|credentials?|secrets?|tokens?|auth|cookies?|keychains?|wallets?|private[_ -]?keys?|api[_ -]?keys?|access[_ -]?keys?|env|models_cache|session_index|rollout)([._ -]|$)|密码|密钥|私钥|口令|凭据|令牌|助记词|\.(pem|key|pfx|p12|kdbx?|keystore|jks|gpg|ovpn|mobileprovision|sqlite3?|db|log|jsonl)$"#
    )

    enum Scope: String { case both, top, outputs }

    static func scan(root: URL, scope: Scope = .both) throws -> [Artifact] {
        let root = root.standardizedFileURL
        guard root.isFileURL, isDirectory(root) else { throw CocoaError(.fileReadNoPermission) }
        let isDefault = root.path == fm.homeDirectoryForCurrentUser
            .appendingPathComponent("Documents/Codex").standardizedFileURL.path
        let children = try entries(root)
        var groups: [(directory: URL, day: String, items: [URL])] = []
        var structural = Set<URL>()
        let mode: Scope = isDefault ? .outputs : scope
        for date in children where mode != .top && date.lastPathComponent.range(of: dayPattern, options: .regularExpression) != nil && isDirectory(date) {
            for project in (try? entries(date)) ?? [] where isDirectory(project) {
                let out = project.appendingPathComponent("outputs", isDirectory: true)
                guard isDirectory(out) else { continue }
                structural.insert(date)
                guard let items = try? entries(out).filter(isEligible), !items.isEmpty else { continue }
                groups.append((project, date.lastPathComponent, items))
            }
        }
        if mode != .outputs {
            // A date directory containing projects is scaffolding in mixed mode.
            // Keep unrelated top-level work, even when the first outputs folder is empty.
            let direct = children.filter { !structural.contains($0) && isEligible($0) }
            if !direct.isEmpty { groups.append((root, "", direct)) }
        }
        let sessions = isDefault ? sessionTitles(days: Set(groups.map(\.day))) : [:]
        let date = DateFormatter()
        date.locale = Locale(identifier: "en_US_POSIX")
        date.dateFormat = "yyyy-MM-dd"
        var result: [Artifact] = []
        for group in groups {
            let match = sessions[group.directory.standardizedFileURL.path]
            var pages: [String: String] = [:]
            for item in group.items where kind(item.pathExtension.lowercased()) == "web" && !isDirectory(item) {
                pages[item.path] = pageTitle(item)
            }
            let fallback = pages.count == 1 ? pages.values.first : nil
            let title = match?.title ?? (group.day.isEmpty ? group.directory.lastPathComponent : fallback ?? descriptiveName(group.items))
            var items = group.items
            if isDefault {
                // Expose a rendered gallery one level down, never a source tree or a mixed folder.
                for folder in group.items where isDirectory(folder) {
                    guard let children = try? entries(folder), children.allSatisfy({
                        values($0)?.isRegularFile == true && ["image", "video"].contains(kind($0.pathExtension.lowercased()))
                    }) else { continue }
                    items += children.filter(isEligible)
                }
            }
            for item in items {
                guard let info = try? item.resourceValues(forKeys: keys) else { continue }
                let modified = info.contentModificationDate ?? Date(timeIntervalSince1970: 0)
                let folder = info.isDirectory == true
                let ext = folder ? "" : item.pathExtension.lowercased()
                result.append(Artifact(
                    id: digest(item.path), identity: identity(info,root:root.path),
                    path: item.path, name: item.lastPathComponent,
                    project: group.directory.lastPathComponent, title: title, page: pages[item.path] ?? "",
                    day: group.day.isEmpty ? date.string(from: modified) : group.day,
                    thread: match?.id ?? "", modified: modified.timeIntervalSince1970,
                    bytes: folder ? 0 : Int64(info.fileSize ?? 0),
                    ext: ext, kind: folder ? "folder" : kind(ext), folder: folder
                ))
            }
        }
        return result.sorted { $0.modified == $1.modified ? $0.path < $1.path : $0.modified > $1.modified }
    }

    private static let hex = Array("0123456789abcdef".utf8)
    // Verify both the path and the version just before handing a URL to another app.
    // Query a fresh URL, as directory enumeration may have cached its resource values.
    static func isCurrent(_ item: Artifact, root: URL) -> Bool {
        let url = URL(fileURLWithPath:item.path, isDirectory:item.folder)
        guard let info = try? url.resourceValues(forKeys:keys),
              let modified = info.contentModificationDate,
              modified.timeIntervalSince1970 == item.modified else { return false }
        if item.folder { return info.isDirectory == true }
        return info.isRegularFile == true && Int64(info.fileSize ?? 0) == item.bytes &&
            identity(info,root:root.standardizedFileURL.path) == item.identity
    }

    static func digest(_ value: String) -> String {
        let hash = SHA256.hash(data: Data(value.utf8))
        var digits: [UInt8] = []
        digits.reserveCapacity(64)
        for byte in hash {
            digits.append(hex[Int(byte >> 4)])
            digits.append(hex[Int(byte & 15)])
        }
        return String(decoding:digits,as:UTF8.self)
    }

    // A secondary local identifier for a missing path. Do not match hard links,
    // different libraries, or files that merely have the same contents or name.
    static func identity(_ meta: URLResourceValues, root: String) -> String? {
        guard meta.isRegularFile == true, meta.volumeIsLocal == true, meta.linkCount == 1,
              let volume = meta.volumeUUIDString, let file = meta.fileIdentifier, file != 0,
              let created = meta.creationDate else { return nil }
        return digest("\(root)\0\(volume)\0\(file)\0\(created.timeIntervalSinceReferenceDate.bitPattern)")
    }

    private static func entries(_ directory: URL) throws -> [URL] {
        try fm.contentsOfDirectory(at: directory, includingPropertiesForKeys: Array(keys), options: .skipsHiddenFiles)
    }

    static func values(_ url: URL) -> URLResourceValues? {
        guard let v = try? url.resourceValues(forKeys: keys),
              v.isSymbolicLink != true, v.isAliasFile != true, v.isHidden != true,
              v.isPackage != true, !url.lastPathComponent.hasPrefix(".")
        else { return nil }
        return v
    }

    private static func isDirectory(_ url: URL) -> Bool { values(url)?.isDirectory == true }

    private static func isEligible(_ url: URL) -> Bool {
        guard let v = values(url), v.isDirectory == true || v.isRegularFile == true,
              url.path != Bundle.main.bundleURL.path else { return false }
        let name = url.lastPathComponent.lowercased()
        guard distribution.firstMatch(in: name, range: NSRange(name.startIndex..., in: name)) == nil,
              name != "shizuo.exe", !name.hasSuffix(".shizuo"), !name.hasPrefix("~$"), !name.hasSuffix("~"),
              !["node_modules", "vendor", "__pycache__", "thumbs.db", "desktop.ini"].contains(name)
        else { return false }
        return sensitive.firstMatch(in: name, range: NSRange(name.startIndex..., in: name)) == nil
    }

    private static func kind(_ ext: String) -> String {
        switch ext {
        case "jpg", "jpeg", "jfif", "png", "svg", "webp", "heif", "heic", "avif", "gif", "bmp", "ico", "tiff", "tif", "dng", "apng": return "image"
        case "mp4", "mov", "mkv", "webm", "avi", "mpg", "mpeg", "m4v", "flv": return "video"
        case "html", "htm", "xhtml": return "web"
        case "blend", "glb", "gltf", "usdz", "obj", "fbx", "3ds", "c4d", "stl", "sketch", "fig", "psd", "ai", "aep", "prproj", "indd", "eps", "xcf": return "design"
        case "pdf", "doc", "docx", "md", "markdown", "txt", "rtf", "odt", "pages", "xls", "xlsx", "ods", "numbers", "csv", "ppt", "pptx", "keynote", "epub": return "doc"
        case "mp3", "wav", "aac", "flac", "m4a", "ogg", "opus", "aiff", "caf": return "audio"
        case "js", "ts", "css", "jsx", "tsx", "vue", "svelte", "rs", "py", "rb", "php", "lua", "sql", "go", "java", "kt", "swift", "c", "cpp", "h", "m", "cs", "sh", "zsh", "ps1", "command", "json", "yaml", "yml", "xml", "toml", "patch", "diff", "ipynb": return "code"
        case "zip", "7z", "rar", "gz", "bz2", "xz", "zst", "tgz", "tar", "dmg", "iso": return "archive"
        default: return "other"
        }
    }

    // Older sessions may have no local metadata. Never associate them by name or timestamp.
    private static func descriptiveName(_ files: [URL]) -> String {
        let sorted = files.sorted { $0.lastPathComponent < $1.lastPathComponent }
        let names = sorted.map { $0.deletingPathExtension().lastPathComponent }
        let stems = names.map { $0.replacingOccurrences(of: #"^\d+[-_ ]+"#, with: "", options: .regularExpression) }
        let heads = stems.compactMap { $0.split(whereSeparator: { "-_ ".contains($0) }).first.map(String.init) }
        let count = heads.reduce(into: [String: Int]()) { $0[$1, default: 0] += 1 }
        if let first = stems.first, stems.allSatisfy({ $0 == first }) {
            return first.replacingOccurrences(of: #"[-_]+"#, with: " ", options: .regularExpression)
        }
        if let shared = heads.first(where: { $0.count >= 3 && (count[$0] ?? 0) * 2 >= stems.count }) {
            return shared
        }
        return stems.prefix(3).joined(separator: " · ")
    }

    // Only read a bounded text prefix. No web view, script execution, or URL loading.
    private static func pageTitle(_ url: URL) -> String? {
        let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
        guard fd >= 0 else { return nil }
        let file = FileHandle(fileDescriptor: fd, closeOnDealloc: true)
        guard let data = try? file.read(upToCount: 24_576) else { return nil }
        var head = String(decoding: data, as: UTF8.self)
        head = head.replacingOccurrences(of: #"(?is)<!--.*?-->|<script\b[^>]*>.*?</script\s*>|<style\b[^>]*>.*?</style\s*>"#, with: "", options: .regularExpression)
        if let end = head.range(of: #"(?i)</head\b|<body\b|<script\b|<!--"#, options: .regularExpression) {
            head = String(head[..<end.lowerBound])
        }
        guard let start = head.range(of: #"(?i)<title(?:\s+[^>]*)?>"#, options: .regularExpression),
              let end = head[start.upperBound...].range(of: #"(?i)</title\s*>"#, options: .regularExpression) else { return nil }
        let title = head[start.upperBound..<end.lowerBound].split(whereSeparator: { $0.isWhitespace }).joined(separator: " ")
            .replacingOccurrences(of: "&amp;", with: "&").replacingOccurrences(of: "&quot;", with: "\"")
        guard (1...55).contains(title.count), !title.contains("<"), !title.contains("�"),
              !["document", "untitled", "index"].contains(title.lowercased()) else { return nil }
        return title
    }

    private struct Session {
        let id: String
        let title: String?
    }

    // Rollouts append to their body, but their initial ID and working directory stay fixed.
    private static let headerCache: NSCache<NSString, NSString> = {
        let cache = NSCache<NSString, NSString>()
        cache.countLimit = 4096
        return cache
    }()

    private static func readTitles(_ index: URL) -> [String: String] {
        guard let info = try? index.resourceValues(forKeys: keys), info.isRegularFile == true,
              info.isSymbolicLink != true, (info.fileSize ?? .max) <= 16_777_216,
              let data = try? Data(contentsOf: index) else { return [:] }
        var titles: [String: String] = [:]
        for row in data.split(separator: 10) {
            guard let record = try? JSONSerialization.jsonObject(with: row) as? [String: Any],
                  let id = record["id"] as? String, UUID(uuidString: id) != nil,
                  let text = record["thread_name"] as? String else { continue }
            let title = text.trimmingCharacters(in: .whitespacesAndNewlines)
            if !title.isEmpty { titles[id] = title }
        }
        return titles
    }

    private static func sessionTitles(days: Set<String>) -> [String: Session] {
        guard !days.isEmpty else { return [:] }
        let codex = fm.homeDirectoryForCurrentUser.appendingPathComponent(".codex", isDirectory: true)
        let titles = readTitles(codex.appendingPathComponent("session_index.jsonl"))
        let dirs = days.sorted().map { "sessions/" + $0.replacingOccurrences(of: "-", with: "/") }
        var idsByDirectory: [String: Set<String>] = [:]
        for dir in dirs + ["archived_sessions"] {
            let directory = codex.appendingPathComponent(dir, isDirectory: true)
            guard isDirectory(directory), let metadata = try? entries(directory) else { continue }
            for file in metadata {
                guard file.lastPathComponent.hasPrefix("rollout-"), file.pathExtension == "jsonl",
                      values(file)?.isRegularFile == true else { continue }
                let id = String(file.deletingPathExtension().lastPathComponent.suffix(36))
                guard UUID(uuidString: id) != nil, let cwd = sessionDirectory(file, id: id) else { continue }
                idsByDirectory[cwd, default: []].insert(id)
            }
        }
        return idsByDirectory.compactMapValues { ids in
            guard ids.count == 1, let id = ids.first else { return nil }
            return Session(id: id, title: titles[id])
        }
    }

    // Stop at the first newline. Never parse conversation messages or tool output.
    private static func sessionDirectory(_ file: URL, id: String) -> String? {
        let key = file.path as NSString
        if let hit = headerCache.object(forKey: key) { return hit.length == 0 ? nil : hit as String }
        let fd = open(file.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
        guard fd >= 0 else { return nil }
        guard let stream = fdopen(fd, "r") else { close(fd); return nil }
        defer { fclose(stream) }
        var line = [CChar](repeating: 0, count: 131_072)
        guard fgets(&line, Int32(line.count), stream) != nil else { return nil }
        let first = line.withUnsafeBufferPointer { raw in
            Data(bytes: raw.baseAddress!, count: strlen(raw.baseAddress!))
        }
        guard let record = try? JSONSerialization.jsonObject(with: first) as? [String: Any],
              record["type"] as? String == "session_meta",
              let payload = record["payload"] as? [String: Any], payload["id"] as? String == id
        else { return nil }
        guard let source = payload["source"] as? String, source != "subagent",
              let cwd = payload["cwd"] as? String, cwd.hasPrefix("/") else {
            headerCache.setObject("", forKey: key)
            return nil
        }
        let path = URL(fileURLWithPath: cwd, isDirectory: true).standardizedFileURL.path
        headerCache.setObject(path as NSString, forKey: key)
        return path
    }
}
