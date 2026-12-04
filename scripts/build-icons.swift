// Render the shared SVG's rectangles, lines and polylines with macOS Core Graphics.
// Run from the repository root: swift scripts/build-icons.swift
import Foundation
#if canImport(FoundationXML)
import FoundationXML
#endif
import CoreGraphics
import ImageIO

final class Icon: NSObject, XMLParserDelegate {
    var shapes: [(String, [String: String])] = []
    func parser(_ parser: XMLParser, didStartElement name: String,
                namespaceURI: String?, qualifiedName: String?,
                attributes: [String: String]) {
        if ["rect", "line", "polyline"].contains(name) { shapes.append((name, attributes)) }
    }
    func png(_ size: Int) throws -> Data {
        let context = CGContext(data: nil, width: size, height: size,
            bitsPerComponent: 8, bytesPerRow: 0,
            space: CGColorSpace(name: CGColorSpace.sRGB)!,
            bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        context.translateBy(x: 0, y: CGFloat(size))
        context.scaleBy(x: CGFloat(size) / 256, y: -CGFloat(size) / 256)
        for (name, r) in shapes {
            func value(_ key: String) -> CGFloat { CGFloat(Double(r[key] ?? "0")!) }
            func color(_ hex: String) -> CGColor {
                let rgb = UInt32(hex.dropFirst(), radix: 16)!
                return CGColor(srgbRed: CGFloat((rgb >> 16) & 255) / 255,
                    green: CGFloat((rgb >> 8) & 255) / 255,
                    blue: CGFloat(rgb & 255) / 255, alpha: 1)
            }
            let path: CGPath
            if name == "rect" {
                let box = CGRect(x: value("x"), y: value("y"),
                    width: value("width"), height: value("height"))
                path = CGPath(roundedRect: box, cornerWidth: value("rx"),
                    cornerHeight: value("rx"), transform: nil)
            } else {
                let line = CGMutablePath()
                let points: [CGPoint]
                if name == "line" {
                    points = [CGPoint(x: value("x1"), y: value("y1")),
                              CGPoint(x: value("x2"), y: value("y2"))]
                } else {
                    let numbers = r["points"]!.split { $0 == "," || $0.isWhitespace }
                        .map { CGFloat(Double($0)!) }
                    points = stride(from: 0, to: numbers.count, by: 2).map {
                        CGPoint(x: numbers[$0], y: numbers[$0 + 1])
                    }
                }
                line.addLines(between: points)
                path = line
            }
            if let fill = r["fill"], fill != "none" {
                context.setFillColor(color(fill))
                context.addPath(path)
                context.fillPath()
            }
            if let stroke = r["stroke"] {
                context.setStrokeColor(color(stroke))
                context.setLineWidth(value("stroke-width"))
                context.setLineCap(r["stroke-linecap"] == "round" ? .round : .butt)
                context.setLineJoin(r["stroke-linejoin"] == "round" ? .round : .miter)
                context.addPath(path)
                context.strokePath()
            }
        }
        let data = NSMutableData()
        let output = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(output, context.makeImage()!, nil)
        guard CGImageDestinationFinalize(output) else { throw CocoaError(.fileWriteUnknown) }
        return data as Data
    }
}
let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let icon = Icon()
let parser = XMLParser(contentsOf: root.appendingPathComponent("src/brand/icon.svg"))!
parser.delegate = icon
guard parser.parse(), !icon.shapes.isEmpty else { fatalError("Invalid icon SVG") }
let folder = root.appendingPathComponent("build/Keyano.iconset")
try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
for size in [16, 32, 128, 256, 512] {
    try icon.png(size).write(to: folder.appendingPathComponent("icon_\(size)x\(size).png"))
    try icon.png(size * 2).write(to: folder.appendingPathComponent("icon_\(size)x\(size)@2x.png"))
}
try icon.png(1024).write(to: root.appendingPathComponent("src-tauri/icons/icon.png"))
try icon.png(32).write(to: root.appendingPathComponent("src/brand/favicon.png"))
try icon.png(180).write(to: root.appendingPathComponent("src/brand/apple-touch-icon.png"))
let process = Process()
process.executableURL = URL(fileURLWithPath: "/usr/bin/iconutil")
process.arguments = ["-c", "icns", folder.path, "-o",
    root.appendingPathComponent("src-tauri/icons/icon.icns").path]
try process.run()
process.waitUntilExit()
guard process.terminationStatus == 0 else { fatalError("iconutil failed") }
// Windows ICO entries embed the same PNG artwork at each native size.
func little(_ number: Int, bytes: Int) -> Data {
    Data((0..<bytes).map { UInt8((number >> ($0 * 8)) & 255) })
}
let sizes = [16, 32, 48, 256]
let images = try sizes.map { try icon.png($0) }
var ico = little(0, bytes: 2) + little(1, bytes: 2) + little(sizes.count, bytes: 2)
var offset = 6 + sizes.count * 16
for (size, image) in zip(sizes, images) {
    ico += Data([UInt8(size % 256), UInt8(size % 256), 0, 0])
    ico += little(1, bytes: 2) + little(32, bytes: 2)
    ico += little(image.count, bytes: 4) + little(offset, bytes: 4)
    offset += image.count
}
for image in images { ico += image }
try ico.write(to: root.appendingPathComponent("src-tauri/icons/icon.ico"))
print("Built Keyano web, macOS and Windows icons from src/brand/icon.svg")
