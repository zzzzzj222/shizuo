import Foundation

// Write an authentic 1.2 profile with the old scanner and storage implementation.
// The runner sets CFFIXED_USER_HOME and supplies a unique empty test directory.
@main
struct LegacyFixture {
    static func main() throws {
        let home = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        guard FileManager.default.fileExists(atPath: home.appendingPathComponent("fixture.marker").path)
            else { throw CocoaError(.fileNoSuchFile) }
        let root = home.appendingPathComponent("Documents/Codex", isDirectory: true)
        let items = try Library.scan(root: root)
        guard let item = items.first(where: { $0.name == "原稿.md" }),
              let identity = item.identity else { throw CocoaError(.fileReadUnknown) }
        let version: [String: Any] = [
            "name": item.name, "bytes": item.bytes, "modified": item.modified,
            "latest": items.first?.modified ?? item.modified
        ]
        let record: [String: Any] = [
            "draft": "保留旧版草稿", "note": [item.id: "来自 1.2"],
            "stars": [item.id], "tray": [item.id],
            "versions": [item.id: version], "references": [item.id: identity]
        ]
        let encoded = try JSONSerialization.data(withJSONObject: record)
        let profile = Profiles(home: home)
        try profile.save(String(decoding: encoded, as: UTF8.self), root: root)
        print("PASS 1.2 Swift scanner, file identity and saved profile")
    }
}
