import Foundation

/// One atomic JSON document per selected library. Only the original library
/// inherits the global 1.x preferences. Its original defaults remain untouched.
struct Profiles: Sendable {
    static let limit = 32 * 1024 * 1024
    let location: URL

    init(home: URL = FileManager.default.homeDirectoryForCurrentUser) {
        location = home.appendingPathComponent("Library/Application Support")
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "local.shizuo.mac")
            .appendingPathComponent("Libraries", isDirectory:true)
    }

    func key(_ root: URL) -> String { Library.digest(root.standardizedFileURL.path) }
    func file(_ root: URL) -> URL { location.appendingPathComponent(key(root) + ".json") }

    func load(_ root: URL, defaults: UserDefaults = .standard) throws -> String {
        let path = file(root)
        do {
            let data = try Data(contentsOf:path)
            guard let value = String(data:data,encoding:.utf8),
                  try JSONSerialization.jsonObject(with:data) is [String:Any] else {
                throw CocoaError(.fileReadCorruptFile)
            }
            return value
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            guard let old = defaults.string(forKey:"libraryState") else { return "{}" }
            let id = key(root)
            if defaults.string(forKey:"legacyProfile") == nil {
                defaults.set(id,forKey:"legacyProfile")
            }
            return defaults.string(forKey:"legacyProfile") == id ? old : "{}"
        }
    }

    func save(_ value: String, root: URL) throws {
        let data = Data(value.utf8)
        guard data.count < Self.limit, try JSONSerialization.jsonObject(with:data) is [String:Any] else {
            throw CocoaError(.fileWriteInapplicableStringEncoding)
        }
        try FileManager.default.createDirectory(at:location,withIntermediateDirectories:true,
                                                attributes:[.posixPermissions:0o700])
        try data.write(to:file(root), options:.atomic)
    }
}
