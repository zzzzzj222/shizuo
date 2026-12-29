import Foundation
import ImageIO
import PDFKit
import Vision

/// Local, non-persistent search text. Invoke serially on a background queue.
enum Lettering {
    private static let imageTypes: Set<String> = [
        "png", "apng", "jpg", "jpeg", "jfif", "gif", "bmp", "webp", "tiff", "tif",
        "heic", "heif", "avif", "dng", "ico"
    ]
    private static let maxBytes = 96 * 1024 * 1024
    private static let maxCharacters = 32_768
    private static let documents: Set<String> = ["txt", "md", "markdown", "csv"]

    struct Result {
        let text: String
        let status: String
        init(_ text: String = "", _ status: String = "ok") {
            self.text = text
            self.status = status == "ok" && text.isEmpty ? "empty" : status
        }
        var cut: Bool { status == "cut" }
    }

    static func excerpt(_ url: URL) -> Result {
        let limit = 65_536
        let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
        guard fd >= 0 else { return Result("", "failed") }
        let handle = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        defer { try? handle.close() }
        let data: Data
        do { data = try handle.read(upToCount:limit+1) ?? Data() }
        catch { return Result("", "failed") }
        guard !data.contains(0) else { return Result("", "unsupported") }
        let cut = data.count > limit
        // Avoid a stray replacement character if the prefix ends inside a UTF-8 character.
        for drop in 0...(cut ? 3 : 0) {
            if let text = String(data:data.prefix(limit-drop), encoding:.utf8) { return Result(text,cut ? "cut" : "ok") }
        }
        return Result("", "unsupported")
    }

    static func read(_ url: URL) -> String { inspect(url).text }

    static func inspect(_ url: URL) -> Result {
        autoreleasepool {
            let ext = url.pathExtension.lowercased()
            guard url.isFileURL, (url.host ?? "").isEmpty,
                  ext == "pdf" || imageTypes.contains(ext) || documents.contains(ext) else { return Result("", "unsupported") }
            guard let info = try? url.resourceValues(forKeys: [
                    .isRegularFileKey, .isAliasFileKey, .isSymbolicLinkKey,
                    .ubiquitousItemDownloadingStatusKey, .volumeIsLocalKey, .fileSizeKey
                  ]),
                  info.isRegularFile == true, info.isSymbolicLink != true,
                  info.isAliasFile != true, info.volumeIsLocal == true,
                  info.ubiquitousItemDownloadingStatus != .notDownloaded,
                  let size = info.fileSize else { return Result("", "failed") }
            guard size > 0 else { return Result() }
            if documents.contains(ext) { return excerpt(url) }
            guard size <= maxBytes else { return Result("", "unsupported") }
            guard let bytes = try? Data(contentsOf: url, options: .mappedIfSafe),
                  bytes.count == size else { return Result("", "failed") }
            return ext == "pdf" ? pages(bytes) : recognize(bytes)
        }
    }

    private static func pages(_ bytes: Data) -> Result {
        guard let pdf = PDFDocument(data: bytes), !pdf.isLocked, pdf.allowsCopying else { return Result("", "unsupported") }
        var partial = pdf.pageCount > 4
        var result = ""
        for n in 0..<min(4, pdf.pageCount) {
            guard let page = pdf.page(at: n), let text = page.string, !text.isEmpty else { continue }
            if !result.isEmpty { result.append("\n") }
            let room = max(0, min(8192, maxCharacters - result.count))
            if text.count > room { partial = true }
            result += text.prefix(room)
            if result.count >= maxCharacters { partial = true; break }
        }
        return Result(result,partial ? "cut" : "ok")
    }

    private static func recognize(_ bytes: Data) -> Result {
        let flags = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(bytes as CFData, flags),
              CGImageSourceGetCount(source) > 0,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, flags) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              min(width, height) >= 24, width <= 120_000_000 / height else { return Result("", "unsupported") }
        let options: [CFString: Any] = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2048
        ]
        guard let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary),
              max(image.width, image.height) <= 2048, min(image.width, image.height) >= 24,
              let rgb = CGColorSpace(name: CGColorSpace.sRGB),
              let canvas = CGContext(data: nil, width: image.width, height: image.height,
                                     bitsPerComponent: 8, bytesPerRow: image.width * 4, space: rgb,
                                     bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return Result("", "unsupported") }
        let rect = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        canvas.setFillColor(gray: 1, alpha: 1)
        canvas.fill(rect)
        canvas.draw(image, in: rect)
        guard let input = canvas.makeImage() else { return Result("", "unsupported") }

        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.usesLanguageCorrection = true
        request.preferBackgroundProcessing = true
        do {
            try VNImageRequestHandler(cgImage: input, options: [:]).perform([request])
        } catch {
            return Result("", "failed")
        }
        let lines = (request.results ?? []).prefix(512).compactMap { $0.topCandidates(1).first?.string }
        let text = lines.joined(separator: "\n")
        let partial = text.count > maxCharacters || (request.results?.count ?? 0) > 512
        return Result(String(text.prefix(maxCharacters)),partial ? "cut" : "ok")
    }
}
