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
