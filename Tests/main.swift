import Foundation
import CryptoKit

let fm = FileManager.default
let home = fm.homeDirectoryForCurrentUser
guard home.lastPathComponent.hasPrefix("shizuo-index-test-") else { fatalError("Use Tests/run.sh and an isolated home") }
func file(_ path:String, _ content:String = "abc") throws {
    let url = home.appendingPathComponent(path)
    try fm.createDirectory(at:url.deletingLastPathComponent(), withIntermediateDirectories:true)
    try Data(content.utf8).write(to:url)
}
func link(_ path:String, _ target:String) throws {
    let url = home.appendingPathComponent(path)
    try fm.createDirectory(at:url.deletingLastPathComponent(), withIntermediateDirectories:true)
    try fm.createSymbolicLink(at:url, withDestinationURL:home.appendingPathComponent(target))
}
let root = home.appendingPathComponent("Documents/Codex")
let p1 = "Documents/Codex/2026-11-09/a"
let p2 = "Documents/Codex/2026-11-09/b"
let p3 = "Documents/Codex/2026-11-09/c"
let id1 = UUID().uuidString
let id2 = UUID().uuidString
let id3 = UUID().uuidString
let index = ".codex/session_index.jsonl"
func header(_ path:String, _ id:String, _ sub:Bool = false) throws {
  let source = sub ? #"{"subagent":"test"}"# : #""vscode""#
  let cwd = home.appendingPathComponent(path).path
  try file(".codex/sessions/2026/11/09/rollout-2026-11-09T12-30-55-\(id).jsonl",
      """
      {"type":"session_meta","payload":{"id":"\(id)","source":\(source),"cwd":"\(cwd)"}}
      {"type":"event_message","payload":{"text":"must never be indexed"}}
      """)
}
try header(p1,id1)
try header(p2,id2)
try header(p3,id3,true)
try file(index, """
{"id":"\(id1)","thread_name":"old"}
invalid
{"id":"\(id1)","thread_name":"first title"}
{"id":"\(id3)","thread_name":"secret subagent"}
""")
let regular = ["sample.png", "a.ZIP", "mock.docx", "bbb.swift", "hello.pdf"]
for name in regular { try file("\(p1)/outputs/\(name)") }
for name in [".env","passwords.txt","id_rsa.pub","api-key.txt","sensitive.p12","拾作源码.zip","Models_cache.backup.json","~$word.docx","credentials.json","测试密钥分享.txt"] {
    try file("\(p1)/outputs/\(name)")
}
try file("\(p1)/outputs/test.html", "<html><head><!--<title>ignore</title>--><script>let tag='<title>ignore</title>'</script><TITLE>  two  &amp;   one </TITLE></head></html>")
try file("\(p1)/outputs/Mixed/some.jpg")
try file("\(p1)/outputs/Mixed/docs.md")
try file("\(p1)/outputs/Mixed/media/video.mp4")
try file("\(p1)/outputs/Album/photo.png")
try file("\(p1)/outputs/Album/video.mov")
try file("\(p1)/outputs/Album/.hidden.jpg")
try file("\(p1)/outputs/Fake.app/Contents/Info.plist")
try file("\(p1)/work/ignored.png")
try link("\(p1)/outputs/shortcut.jpg","\(p1)/outputs/sample.png")
try link("\(p1)/outputs/DeepShortcut","\(p1)/outputs/Album")
try link("Documents/Codex/2026-11-09/d","\(p1)")
try file("\(p2)/outputs/sample.html","<title>second page</title>")
try file("\(p3)/outputs/test.txt")
let artifacts = try Library.scan(root:root)
let snapshot = LibrarySnapshot(root: root, items: artifacts)
let same = try Library.scan(root:root)
precondition(snapshot.matches(root:root,items:same,revision:snapshot.revision))
precondition(!snapshot.matches(root:root,items:same,revision:nil))
precondition(!snapshot.matches(root:home,items:same,revision:snapshot.revision))
let expected = Set(regular + ["Mixed","Album","photo.png","video.mov","test.html","sample.html","test.txt"])
print("expected",expected.count, "actual",artifacts.count)
if Set(artifacts.map(\.name)) != expected {
 print("extras",Set(artifacts.map(\.name)).subtracting(expected))
 print("missing",expected.subtracting(Set(artifacts.map(\.name))))
 exit(1)
}
precondition(artifacts.count == expected.count)
for a in artifacts {
 precondition(a.id == SHA256.hash(data:Data(a.path.utf8)).map{String(format:"%02x",$0)}.joined())
 precondition(a.day=="2026-11-09")
 if a.project=="a" {
  precondition(a.thread==id1 && a.title=="first title")
  if a.name=="test.html" { precondition(a.page=="two & one") }
 } else if a.project=="b" { precondition(a.thread==id2 && a.page=="second page" && a.title==a.page) }
 else if a.project=="c" { precondition(a.thread=="" && a.title=="test") }
 else { fatalError("unknown project") }
 if a.kind != "web" { precondition(a.page=="") }
 if a.folder { precondition(a.bytes==0 && a.kind=="folder") }
}
try file(index, "{\"id\":\"\(id1)\",\"thread_name\":\"new title\"}")
let updated = try Library.scan(root:root)
precondition(!snapshot.matches(root:root,items:updated,revision:snapshot.revision))
print("PASS: unchanged scans skip delivery, title changes, new roots and new views refresh")
precondition(updated.filter{$0.project=="a"}.allSatisfy{$0.title=="new title"})
try file("other/path/photo.JPG")
try file("other/path/sub/render.png")
try file("other/path/.hidden.png")
let direct = try Library.scan(root:home.appendingPathComponent("other/path"))
precondition(direct.count == 2 && Set(direct.map(\.name)) == ["sub","photo.JPG"] && direct.allSatisfy{$0.thread==""})
try file("custom/2026-12-01/go/outputs/abc.jpeg")
try file("custom/2026-12-01/go/outputs/sub/render.png")
try file("custom/2026-12-01/go/work/def.jpeg")
let custom = try Library.scan(root:home.appendingPathComponent("custom"))
precondition(custom.count==2 && Set(custom.map(\.name)) == ["abc.jpeg","sub"] && custom.allSatisfy{$0.day=="2026-12-01" && $0.thread==""})
print("PASS: primary / child sessions, live titles, fallback, page title, album, path, filtering, symlink, package, custom roots")
try header(p1,UUID().uuidString)
let ambiguous = try Library.scan(root:root)
precondition(ambiguous.filter{$0.project=="a"}.allSatisfy{$0.thread.isEmpty})
print("PASS: ambiguous project associations suppressed")
let name = "other/path/photo.JPG"
let oldPhoto = direct.first { $0.name == "photo.JPG" }!
let newPhoto = home.appendingPathComponent("other/path/retitled.JPG")
try fm.moveItem(at:home.appendingPathComponent(name),to:newPhoto)
let renamed = try Library.scan(root:home.appendingPathComponent("other/path")).first { $0.name == "retitled.JPG" }!
precondition(oldPhoto.id != renamed.id)
if oldPhoto.identity != nil {
    precondition(renamed.identity == oldPhoto.identity)
    let copy = home.appendingPathComponent("other/path/copy.JPG")
    try fm.copyItem(at:newPhoto,to:copy)
    let second = try Library.scan(root:home.appendingPathComponent("other/path")).first { $0.name == "copy.JPG" }!
    precondition(renamed.identity != second.identity)
    try fm.linkItem(at:newPhoto,to:home.appendingPathComponent("other/path/hard.JPG"))
    let linked = try Library.scan(root:home.appendingPathComponent("other/path"))
    precondition(linked.filter { ["hard.JPG","retitled.JPG"].contains($0.name) }.allSatisfy { $0.identity == nil })
    print("PASS: rename identity, copies and hard links")
} else { print("SKIP: temporary volume has no local file identity") }
let text = "蓝调航线"
let longText = String(repeating:"海",count:21_850)
for ext in ["txt","md","markdown","csv","swift"] {
    let name = "excerpt/example.\(ext)"
    try file(name,text)
    precondition(Lettering.read(home.appendingPathComponent(name)) == (ext == "swift" ? "" : text))
}
try file("excerpt/large.txt",longText)
let excerpt = Lettering.excerpt(home.appendingPathComponent("excerpt/large.txt"))
precondition(excerpt.cut && !excerpt.text.contains("�") && excerpt.text.utf8.count == 65_535)
try file("excerpt/binary.md","A\0B")
try link("excerpt/link.md","excerpt/example.md")
for name in ["excerpt/binary.md","excerpt/link.md"] {
    precondition(Lettering.read(home.appendingPathComponent(name)).isEmpty)
}
print("PASS: bounded UTF-8 document search, code exclusion, binary content, symlink")

let mixed = home.appendingPathComponent("mixed")
try file("mixed/交付说明.txt")
let mixedFirst = try Library.scan(root:mixed)
precondition(mixedFirst.count == 1 && Library.isCurrent(mixedFirst[0],root:mixed))
try fm.createDirectory(at:mixed.appendingPathComponent("2026-02-18/project/outputs"),withIntermediateDirectories:true)
let emptySubtree = try Library.scan(root:mixed)
precondition(emptySubtree == mixedFirst)
try file("mixed/2026-02-18/project/outputs/新稿.txt")
let both = try Library.scan(root:mixed)
let tasks = try Library.scan(root:mixed, scope:.outputs)
let top = try Library.scan(root:mixed, scope:.top)
precondition(Set(both.map(\.name)) == Set(["交付说明.txt","新稿.txt"]))
precondition(tasks.map(\.name) == ["新稿.txt"])
precondition(Set(top.map(\.name)) == Set(["2026-02-18","交付说明.txt"]))
let old = mixed.appendingPathComponent("交付说明.txt")
try fm.moveItem(at:old,to:mixed.appendingPathComponent("旧稿.txt"))
try file("mixed/交付说明.txt","replacement")
precondition(!Library.isCurrent(mixedFirst[0],root:mixed))
let replace = try Library.scan(root:mixed).first { $0.name == "交付说明.txt" }!
try Data("atomic editor replacement".utf8).write(to:old,options:.atomic)
precondition(!Library.isCurrent(replace,root:mixed))
precondition(Lettering.inspect(old).status == "ok")
precondition(Lettering.inspect(home.appendingPathComponent("excerpt/large.txt")).status == "cut")
precondition(Lettering.inspect(home.appendingPathComponent("excerpt/binary.md")).status == "unsupported")
precondition(Lettering.inspect(home.appendingPathComponent("missing.txt")).status == "failed")
try file("mixed/空白.txt","")
precondition(Lettering.inspect(mixed.appendingPathComponent("空白.txt")).status == "empty")
print("PASS: mixed roots, explicit scope, replaced paths and search coverage states")

let profiles = Profiles(home:home)
let legacy = #"{"draft":"旧版要求","stars":["abc"]}"#
let suite = "local.shizuo.tests.storage." + UUID().uuidString
let isolated = UserDefaults(suiteName:suite)!
defer { isolated.removePersistentDomain(forName:suite) }
isolated.set(legacy,forKey:"libraryState")
let imported = try profiles.load(root, defaults:isolated)
let fresh = try profiles.load(mixed, defaults:isolated)
precondition(imported == legacy && fresh == "{}")
let large = #"{"note":{"abc":""# + String(repeating:"字",count:720_000) + #""}}"#
try profiles.save(large,root:root)
try profiles.save(#"{"draft":"乙"}"#,root:mixed)
let again = try profiles.load(root, defaults:isolated)
let other = try profiles.load(mixed, defaults:isolated)
precondition(again == large && other == #"{"draft":"乙"}"#)
precondition(isolated.string(forKey:"libraryState") == legacy)
do { try profiles.save("invalid",root:root); fatalError("accepted invalid data") } catch {}
let recovered = try profiles.load(root, defaults:isolated)
precondition(recovered == large)
print("PASS: 1.1 profile preserved, independent libraries, 2+ MB roundtrip, invalid write leaves prior data intact")
