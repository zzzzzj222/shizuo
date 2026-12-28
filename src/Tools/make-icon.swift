#!/usr/bin/env swift
import AppKit

func fail(_ message: String) -> Never {
    FileHandle.standardError.write(Data((message + "\n").utf8))
    exit(1)
}

guard CommandLine.arguments.count == 3 else { fail("Usage: swift Tools/make-icon.swift UI/logo.svg AppIcon.icns") }
let input = URL(fileURLWithPath: CommandLine.arguments[1]).standardizedFileURL
let target = URL(fileURLWithPath: CommandLine.arguments[2]).standardizedFileURL
guard target.pathExtension == "icns", let logo = NSImage(contentsOf: input) else { fail("Check the input SVG and output .icns path.") }
let fm = FileManager.default
let set = target.deletingLastPathComponent().appendingPathComponent("AppIcon-\(UUID().uuidString).iconset")
try fm.createDirectory(at: set, withIntermediateDirectories: true)
defer { try? fm.removeItem(at: set) }

// Four continuous corners at the standard macOS 824 pt footprint.
func tilePath() -> CGPath {
    let path = CGMutablePath()
    path.move(to: CGPoint(x: 512, y: 924))
    for corner in 0..<4 {
        let t = CGAffineTransform(translationX: 512, y: 512).rotated(by: -.pi * 0.5 * CGFloat(corner))
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: x, y: y).applying(t) }
        path.addLine(to: p(141,412))
        path.addCurve(to: p(361,361), control1: p(271,412), control2: p(318,404))
        path.addCurve(to: p(412,141), control1: p(404,318), control2: p(412,271))
    }
    path.closeSubpath()
    return path
}

func png(_ size: Int) -> Data {
    let renderSize = max(256, size)
    guard let ctx = CGContext(data: nil, width: renderSize, height: renderSize, bitsPerComponent: 8, bytesPerRow: 0,
                             space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
        fail("Cannot allocate icon canvas")
    }
    let scale = CGFloat(renderSize) / 1024
    ctx.scaleBy(x: scale, y: scale)
    let tile = tilePath()
    ctx.saveGState()
    ctx.setShadow(offset: CGSize(width: 0, height: -17), blur: 34, color: CGColor(gray: 0, alpha: 0.23))
    ctx.addPath(tile)
    ctx.setFillColor(CGColor(gray: 1, alpha: 1))
    ctx.fillPath()
    ctx.restoreGState()
    ctx.saveGState()
    ctx.addPath(tile)
    ctx.clip()
    let colors = [CGColor(srgbRed: 1, green: 1, blue: 1, alpha: 1),
                  CGColor(srgbRed: 0.967, green: 0.998, blue: 0.986, alpha: 1),
                  CGColor(srgbRed: 0.856, green: 0.951, blue: 0.923, alpha: 1)]
    let gradient = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB), colors: colors as CFArray, locations: [0,0.55,1])!
    ctx.drawLinearGradient(gradient, start: CGPoint(x: 512, y: 924), end: CGPoint(x: 512, y: 100), options: [])
    ctx.addPath(tile)
    ctx.setLineWidth(7)
    ctx.setStrokeColor(CGColor(gray: 1, alpha: 0.76))
    ctx.strokePath()
    ctx.restoreGState()

    // The drawn mark spans 72 of the logo's 80 viewBox units.
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
    ctx.setShadow(offset: CGSize(width: 0, height: -6), blur: 10,
                  color: CGColor(srgbRed: 0.02, green: 0.30, blue: 0.22, alpha: 0.13))
    ctx.beginTransparencyLayer(auxiliaryInfo: nil)
    logo.draw(in: NSRect(x: 189, y: 190, width: 624, height: 624))
    ctx.endTransparencyLayer()
    NSGraphicsContext.restoreGraphicsState()
    guard let image = ctx.makeImage() else { fail("Cannot render icon") }
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: size, pixelsHigh: size, bitsPerSample: 8,
                                     samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
                                     bytesPerRow: 0, bitsPerPixel: 32),
          let down = NSGraphicsContext(bitmapImageRep: rep)?.cgContext else { fail("Cannot allocate icon bitmap") }
    down.interpolationQuality = .high
    down.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size))
    guard let data = rep.representation(using: .png, properties: [:]) else { fail("Cannot encode icon") }
    return data
}

for size in [16, 32, 128, 256, 512] {
    for factor in [1, 2] {
        let name = "icon_\(size)x\(size)" + (factor == 2 ? "@2x" : "") + ".png"
        try png(size * factor).write(to: set.appendingPathComponent(name))
    }
}
let task = Process()
task.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
task.arguments = ["--convert", "icns", "--output", target.path, set.path]
try task.run()
task.waitUntilExit()
if task.terminationStatus != 0 { throw CocoaError(.fileWriteUnknown) }
