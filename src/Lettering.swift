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

    static func excerpt(_ url: URL) -> (text: String, cut: Bool) {
        let limit = 65_536
        let fd = open(url.path, O_RDONLY | O_NOFOLLOW | O_CLOEXEC | O_NONBLOCK)
        guard fd >= 0 else { return ("", false) }
        let handle = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        defer { try? handle.close() }
        guard let data = try? handle.read(upToCount:limit+1), !data.contains(0) else { return ("", false) }
        let cut = data.count > limit
        // Avoid a stray replacement character if the prefix ends inside a UTF-8 character.
        for drop in 0...(cut ? 3 : 0) {
            if let text = String(data:data.prefix(limit-drop), encoding:.utf8) { return (text,cut) }
        }
        return ("", false)
    }

    static func read(_ url: URL) -> String {
        autoreleasepool {
            let ext = url.pathExtension.lowercased()
            guard url.isFileURL, (url.host ?? "").isEmpty,
                  ext == "pdf" || imageTypes.contains(ext) || documents.contains(ext),
                  let info = try? url.resourceValues(forKeys: [
                    .isRegularFileKey, .isAliasFileKey, .isSymbolicLinkKey,
                    .ubiquitousItemDownloadingStatusKey, .volumeIsLocalKey, .fileSizeKey
                  ]),
                  info.isRegularFile == true, info.isSymbolicLink != true,
                  info.isAliasFile != true, info.volumeIsLocal == true,
                  info.ubiquitousItemDownloadingStatus != .notDownloaded,
                  let size = info.fileSize, size > 0 else { return "" }
            if documents.contains(ext) { return excerpt(url).text }
            guard size <= maxBytes, let bytes = try? Data(contentsOf: url, options: .mappedIfSafe),
                  bytes.count == size else { return "" }
            return ext == "pdf" ? pages(bytes) : recognize(bytes)
        }
    }

    private static func pages(_ bytes: Data) -> String {
        guard let pdf = PDFDocument(data: bytes), !pdf.isLocked, pdf.allowsCopying else { return "" }
        var result = ""
        for n in 0..<min(4, pdf.pageCount) {
            guard let page = pdf.page(at: n), let text = page.string, !text.isEmpty else { continue }
            if !result.isEmpty { result.append("\n") }
            result += text.prefix(min(8192, maxCharacters - result.count))
            if result.count >= maxCharacters { break }
        }
        return result
    }

    private static func recognize(_ bytes: Data) -> String {
        let flags = [kCGImageSourceShouldCache: false] as CFDictionary
        guard let source = CGImageSourceCreateWithData(bytes as CFData, flags),
              CGImageSourceGetCount(source) > 0,
              let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, flags) as? [CFString: Any],
              let width = properties[kCGImagePropertyPixelWidth] as? Int,
              let height = properties[kCGImagePropertyPixelHeight] as? Int,
              min(width, height) >= 24, width <= 120_000_000 / height else { return "" }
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
                                     bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return "" }
        let rect = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        canvas.setFillColor(gray: 1, alpha: 1)
        canvas.fill(rect)
        canvas.draw(image, in: rect)
        guard let input = canvas.makeImage() else { return "" }

        let request = VNRecognizeTextRequest()
        request.recognitionLevel = .accurate
        request.recognitionLanguages = ["zh-Hans", "en-US"]
        request.usesLanguageCorrection = true
        request.preferBackgroundProcessing = true
        do {
            try VNImageRequestHandler(cgImage: input, options: [:]).perform([request])
        } catch {
            return ""
        }
        let lines = (request.results ?? []).prefix(512).compactMap { $0.topCandidates(1).first?.string }
        return String(lines.joined(separator: "\n").prefix(maxCharacters))
    }
}
