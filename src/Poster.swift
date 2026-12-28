import AppKit
import WebKit

/// Renders only the first static SVG illustration. Source HTML is never navigated
/// to, nor inserted as markup. The isolated document contains a single inert img.
@MainActor final class Poster: NSObject, WKNavigationDelegate {
    private struct Job {
        let url: URL
        let edge: Int
        let done: (String?) -> Void
    }
    private var pending: [Job] = []
    private var current: UUID?
    private var web: WKWebView?

    func render(_ url: URL, edge: Int, completion: @escaping (String?) -> Void) {
        pending.append(Job(url: url, edge: min(edge, 2048), done: completion))
        start()
    }

    private func start() {
        guard current == nil, let job = pending.first else { return }
        let id = UUID()
        current = id
        DispatchQueue.main.asyncAfter(deadline: .now() + 5) { [weak self] in
            self?.finish(id, nil)
        }
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            let source = Poster.extract(job.url)
            DispatchQueue.main.async { [weak self] in
                guard let self, self.current == id else { return }
                guard let source, job.edge > 0 else { self.finish(id, nil); return }
                self.load(source, edge: job.edge)
            }
        }
    }

    private func finish(_ id: UUID, _ result: String?) {
        guard current == id else { return }
        current = nil
        let job = pending.removeFirst()
        // Reuse the isolated process only within a successful batch.
        if pending.isEmpty || result == nil {
            web?.navigationDelegate = nil
            web?.stopLoading()
            web = nil
        }
        job.done(result)
        start()
    }

    private struct Artwork {
        let uri: String
        let ratio: Double
    }

    nonisolated private static func extract(_ url: URL) -> Artwork? {
        guard url.isFileURL, ["html", "htm", "svg"].contains(url.pathExtension.lowercased()),
              let info = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey]),
              info.isRegularFile == true, info.isSymbolicLink != true,
              let size = info.fileSize, (1...1_048_576).contains(size),
              let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount: 1_048_577), data.count == size,
              let text = String(data: data, encoding: .utf8),
              text.range(of: #"<meta\b[^>]*http-equiv\b"#, options: [.regularExpression, .caseInsensitive]) == nil,
              let start = text.range(of: #"<svg\b"#, options: .regularExpression)?.lowerBound,
              let head = text[start...].firstIndex(of: ">"),
              let end = text[head...].range(of: "</svg>")?.upperBound else { return nil }
        let header = text[start...head]
        guard let viewBox = header.range(of: #"viewBox\s*=\s*["'][^"']+["']"#, options: .regularExpression) else { return nil }
        let coords = header[viewBox].dropLast().split(whereSeparator: { $0.isWhitespace || ",=\"'".contains($0) }).compactMap { Double($0) }
        guard coords.count == 4, coords[2] > 0, coords[3] > 0 else { return nil }
        let ratio = coords[2] / coords[3]
        guard (0.25...4).contains(ratio) else { return nil }
        var css = ""
        if let style = text[..<start].range(of: #"<style\s*>"#, options: .regularExpression),
           let stop = text[style.upperBound..<start].range(of: "</style>") {
            css = String(text[style.upperBound..<stop.lowerBound])
        }
        // Only literal SVG graphics with local fragment references. Drop pages
        // requiring active elements, external resources, or XML entities.
        let svg = String(header) + "<style>" + css + "</style>" + String(text[text.index(after: head)..<end])
        let forbidden = #"""
        (?ix)
        <! [^-] | <\?
        | < (?! /? (?:svg|style|title|desc|defs|g|clipPath|mask|path|circle|rect|ellipse|line|polyline|
                       polygon|linearGradient|radialGradient|stop|pattern|symbol|use|text|tspan) \b | !-- )
        | \s on[a-z]+ \s* =
        | (?:href|src) \s* = \s*+ (?! ["'] \x23 )
        | url \s* \( \s*+ ["']?+ (?! \x23 )
        | @ (?! media\b ) | [&\\]
        """#
        guard let filter = try? NSRegularExpression(pattern: forbidden),
              filter.firstMatch(in: svg, range: NSRange(svg.startIndex..., in: svg)) == nil else { return nil }
        return Artwork(uri: "data:image/svg+xml;base64," + Data(svg.utf8).base64EncodedString(), ratio: ratio)
    }

    private func makeView() -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.defaultWebpagePreferences.allowsContentJavaScript = false
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        let view = WKWebView(frame: .zero, configuration: cfg)
        view.navigationDelegate = self
        return view
    }

    private func load(_ art: Artwork, edge: Int) {
        let width = max(1, (Double(edge) * min(1, art.ratio)).rounded())
        let height = max(1, (Double(edge) / max(1, art.ratio)).rounded())
        let view = web ?? makeView()
        view.frame = NSRect(x: 0, y: 0, width: width, height: height)
        web = view
        view.loadHTMLString("""
        <!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; script-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:">
        <style>*{margin:0}img{display:block;width:100vw;height:100vh}</style>
        <img src="\(art.uri)">
        """, baseURL: nil)
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let ok = webView === web && action.targetFrame?.isMainFrame == true &&
            action.navigationType == .other && action.request.url?.absoluteString == "about:blank"
        decisionHandler(ok ? .allow : .cancel)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard web === webView, let id = current else { return }
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        webView.takeSnapshot(with: config) { [weak self] image, _ in
            guard let self, self.current == id else { return }
            self.finish(id, image.flatMap(Self.encode))
        }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        if web === webView, let id = current { finish(id, nil) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if web === webView, let id = current { finish(id, nil) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if web === webView, let id = current { finish(id, nil) }
    }

    private static func encode(_ image: NSImage) -> String? {
        let w = Int(image.size.width), h = Int(image.size.height)
        guard let cg = image.cgImage(forProposedRect: nil, context: nil, hints: nil),
              let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: w, pixelsHigh: h,
                                         bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
                                         colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 32),
              let ctx = NSGraphicsContext(bitmapImageRep: rep)?.cgContext, let pixels = rep.bitmapData else { return nil }
        ctx.draw(cg, in: CGRect(x: 0, y: 0, width: w, height: h))
        var colors = Set<Int>()
        for y in stride(from: 0, to: h, by: max(1, h / 24)) {
            for x in stride(from: 0, to: w, by: max(1, w / 24)) {
                let p = pixels + rep.bytesPerRow * y + x * 4
                colors.insert(Int(p[0]) << 16 | Int(p[1]) << 8 | Int(p[2]))
            }
        }
        guard colors.count > 2, let data = rep.representation(using: .jpeg, properties: [.compressionFactor: 0.91]) else { return nil }
        return "data:image/jpeg;base64," + data.base64EncodedString()
    }
}
