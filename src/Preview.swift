import AppKit
import AVFoundation
import ImageIO
import UniformTypeIdentifiers

/// Decodes a local file into a bounded, metadata-free bitmap. Call on a worker queue.
enum Preview {
    static func render(_ url: URL, edge: Int) -> String? {
        guard url.isFileURL, edge > 0,
              let info = try? url.resourceValues(forKeys: [
                .isRegularFileKey, .isSymbolicLinkKey, .isUbiquitousItemKey,
                .ubiquitousItemDownloadingStatusKey, .volumeIsLocalKey, .fileSizeKey
              ]), info.isRegularFile == true, info.isSymbolicLink != true,
              info.volumeIsLocal != false, info.ubiquitousItemDownloadingStatus != .notDownloaded,
              let bytes = info.fileSize, bytes > 0 else { return nil }

        let limit = min(3072, edge)
        return autoreleasepool {
            let image: CGImage?
            switch url.pathExtension.lowercased() {
            case "png", "apng", "jpg", "jpeg", "jpe", "jfif", "gif", "tif", "tiff", "heic",
                 "heif", "webp", "avif", "bmp", "ico", "icns", "jxl", "psd", "dng", "exr":
                image = raster(url, limit)
            case "mp4", "mov", "m4v", "avi", "mpeg", "mpg", "3gp", "webm", "mkv":
                image = video(url, limit)
            case "pdf":
                image = pdf(url, limit)
            case "svg" where bytes <= 4_000_000:
                image = svg(url, limit)
            default:
                return nil
            }
            guard let image else { return nil }
            return encode(image, limit)
        }
    }

    private static func raster(_ url: URL, _ limit: Int) -> CGImage? {
        let flags = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithURL(url as CFURL, flags),
              CGImageSourceGetCount(source) > 0,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, flags) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              width > 0, height > 0, width <= 180_000_000 / height else { return nil }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: limit
        ]
        return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
    }

    private static func bounds(_ size: CGSize, _ limit: Int) -> CGRect? {
        let longest = max(size.width, size.height)
        guard size.width.isFinite, size.height.isFinite, min(size.width, size.height) > 0,
              longest > 0.00001, longest <= 1_000_000 else { return nil }
        return CGRect(x: 0, y: 0, width: max(1, (size.width / longest * CGFloat(limit)).rounded()),
                      height: max(1, (size.height / longest * CGFloat(limit)).rounded()))
    }

    private static func canvas(_ rect: CGRect) -> CGContext? {
        guard let rgb = CGColorSpace(name: CGColorSpace.sRGB) else { return nil }
        return CGContext(data: nil, width: Int(rect.width), height: Int(rect.height),
                         bitsPerComponent: 8, bytesPerRow: Int(rect.width) * 4, space: rgb,
                         bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue |
                         CGBitmapInfo.byteOrder32Big.rawValue)
    }

    private static func pdf(_ url: URL, _ limit: Int) -> CGImage? {
        guard let document = CGPDFDocument(url as CFURL), document.isUnlocked,
              let page = document.page(at: 1) else { return nil }
        var size = page.getBoxRect(.cropBox).size
        if page.rotationAngle % 180 != 0 { size = CGSize(width: size.height, height: size.width) }
        guard let rect = bounds(size, limit), let context = canvas(rect) else { return nil }
        context.setFillColor(gray: 1, alpha: 1)
        context.fill(rect)
        context.concatenate(page.getDrawingTransform(.cropBox, rect: rect, rotate: 0,
                                                     preserveAspectRatio: true))
        context.drawPDFPage(page)
        return context.makeImage()
    }

    private static func svg(_ url: URL, _ limit: Int) -> CGImage? {
        guard let handle = try? FileHandle(forReadingFrom: url) else { return nil }
        defer { try? handle.close() }
        guard let bytes = try? handle.read(upToCount: 4_000_001), bytes.count <= 4_000_000,
              StaticSVG.accepts(bytes), let vector = NSImage(data: bytes),
              let rect = bounds(vector.size, limit), let context = canvas(rect) else { return nil }
        NSGraphicsContext.saveGraphicsState()
        defer { NSGraphicsContext.restoreGraphicsState() }
        NSGraphicsContext.current = NSGraphicsContext(cgContext: context, flipped: false)
        vector.draw(in: rect, from: .zero, operation: .sourceOver, fraction: 1)
        return context.makeImage()
    }

    /// A single producer stores the frame before signalling the waiting worker.
    private final class Frame: @unchecked Sendable {
        let ready = DispatchSemaphore(value: 0)
        var image: CGImage?
    }

    private static func video(_ url: URL, _ limit: Int) -> CGImage? {
        let frame = Frame()
        let job = Task.detached(priority: .userInitiated) {
            defer { frame.ready.signal() }
            let asset = AVURLAsset(url: url, options: [
                AVURLAssetReferenceRestrictionsKey: AVAssetReferenceRestrictions.forbidAll.rawValue,
                AVURLAssetShouldSupportAliasDataReferencesKey: false
            ])
            let generator = AVAssetImageGenerator(asset: asset)
            generator.appliesPreferredTrackTransform = true
            generator.maximumSize = CGSize(width: limit, height: limit)
            let duration = (try? await asset.load(.duration))?.seconds ?? 0
            let offset = duration.isFinite && duration > 0 ? min(86_400, duration * 0.2) : 0
            let time = CMTime(seconds: offset, preferredTimescale: 600)
            for at in (offset > 0 ? [time, CMTime.zero] : [.zero]) {
                if Task.isCancelled { return }
                let tolerance = at == .zero ? CMTime.positiveInfinity : CMTime(seconds: 0.15, preferredTimescale: 600)
                generator.requestedTimeToleranceBefore = tolerance
                generator.requestedTimeToleranceAfter = tolerance
                if let result = try? await generator.image(at: at) {
                    frame.image = result.image
                    return
                }
            }
        }
        guard frame.ready.wait(timeout: .now() + 6) == .success else {
            job.cancel()
            return nil
        }
        return frame.image
    }

    private static func encode(_ image: CGImage, _ limit: Int) -> String? {
        let size = CGSize(width: image.width, height: image.height)
        let pixels = min(limit, max(image.width, image.height))
        guard let rect = bounds(size, pixels), let context = canvas(rect),
              let raw = context.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
        context.interpolationQuality = .high
        context.draw(image, in: rect)
        let count = context.bytesPerRow * context.height
        var alpha = false
        var visible = false
        for i in stride(from: 3, to: count, by: 4) {
            if raw[i] < 255 { alpha = true }
            if raw[i] > 0 { visible = true }
            if alpha && visible { break }
        }
        guard visible, let bitmap = context.makeImage() else { return nil }
        let format = alpha ? UTType.png : UTType.jpeg
        let output = NSMutableData()
        guard let destination = CGImageDestinationCreateWithData(output, format.identifier as CFString, 1, nil) else { return nil }
        let options: [CFString: Any] = alpha ? [:] : [kCGImageDestinationLossyCompressionQuality: 0.87]
        CGImageDestinationAddImage(destination, bitmap, options as CFDictionary)
        guard CGImageDestinationFinalize(destination) else { return nil }
        return "data:image/\(alpha ? "png" : "jpeg");base64," + output.base64EncodedString()
    }
}

/// Only plain SVG drawing elements, fragment references and literal attributes
/// reach AppKit. No scripts, stylesheets, embedded documents, fonts or resources.
private final class StaticSVG: NSObject, XMLParserDelegate {
    private static let elements: Set<String> = [
        "svg", "defs", "desc", "title", "g", "path", "polygon", "polyline", "line", "rect",
        "circle", "ellipse", "linearGradient", "radialGradient", "stop", "pattern", "clipPath",
        "mask", "symbol", "use"
    ]
    private var rootSeen = false
    private var depth = 0
    private var count = 0
    private var valid = true

    static func accepts(_ bytes: Data) -> Bool {
        guard let text = String(data: bytes, encoding: .utf8), !text.contains("<!DOCTYPE"),
              !text.contains("<!ENTITY"), !text.contains("\0"), !text.contains("&"),
              !text.contains("\\"), !text.contains("@"), !text.contains("/*") else { return false }
        let parser = XMLParser(data: bytes)
        parser.shouldResolveExternalEntities = false
        parser.externalEntityResolvingPolicy = .never
        let checker = StaticSVG()
        parser.delegate = checker
        return parser.parse() && checker.rootSeen && checker.valid
    }

    func parser(_ parser: XMLParser, foundProcessingInstructionWithTarget target: String, data: String?) {
        valid = false
        parser.abortParsing()
    }

    func parser(_ parser: XMLParser, didStartElement tag: String, namespaceURI: String?,
                qualifiedName: String?, attributes: [String: String]) {
        depth += 1
        count += 1
        guard (rootSeen || tag == "svg"), Self.elements.contains(tag), depth <= 64, count <= 45_000,
              attributes.allSatisfy({ key, value in
                  if key == "xmlns" { return value == "http://www.w3.org/2000/svg" }
                  if key == "xmlns:xlink" { return value == "http://www.w3.org/1999/xlink" }
                  if key == "href" || key == "xlink:href" { return value.hasPrefix("#") }
                  let name = key.lowercased()
                  if name.hasPrefix("on") || name.contains(":") || name == "style" || name == "src" { return false }
                  if value.contains(":") { return false }
                  if value.localizedCaseInsensitiveContains("url") {
                      return value.hasPrefix("url(#") && value.firstIndex(of: ")") == value.indices.last
                  }
                  return true
              }) else {
            valid = false
            parser.abortParsing()
            return
        }
        rootSeen = true
    }

    func parser(_ parser: XMLParser, didEndElement tag: String, namespaceURI: String?, qualifiedName: String?) {
        depth -= 1
    }
}
