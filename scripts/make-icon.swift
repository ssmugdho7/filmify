// Draws the Chalchitra Studio app icon (a film frame with a play button on a warm gradient)
// and writes Assets/AppIcon-1024.png. scripts/make-icon.sh turns it into Assets/AppIcon.icns.
// Run: swift scripts/make-icon.swift
import AppKit
import CoreGraphics

let size = 1024.0
let ctx = CGContext(data: nil, width: Int(size), height: Int(size), bitsPerComponent: 8, bytesPerRow: 0,
                    space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
let rgb = CGColorSpace(name: CGColorSpace.sRGB)!
func color(_ r: Double, _ g: Double, _ b: Double, _ a: Double = 1) -> CGColor { CGColor(colorSpace: rgb, components: [r, g, b, a])! }

// macOS icon grid: 824 px body centred in 1024, corner radius ~185, soft drop shadow.
let body = CGRect(x: 100, y: 100, width: 824, height: 824)
let bodyPath = CGPath(roundedRect: body, cornerWidth: 185, cornerHeight: 185, transform: nil)

ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -12), blur: 28, color: color(0, 0, 0, 0.35))
ctx.addPath(bodyPath); ctx.setFillColor(color(0.9, 0.3, 0.2)); ctx.fillPath()
ctx.restoreGState()

// Warm gradient: amber (top-left) to coral to deep magenta (bottom-right).
ctx.saveGState()
ctx.addPath(bodyPath); ctx.clip()
let gradient = CGGradient(colorsSpace: rgb, colors: [color(1.0, 0.76, 0.24), color(0.98, 0.42, 0.26), color(0.72, 0.13, 0.42)] as CFArray,
                          locations: [0, 0.5, 1])!
ctx.drawLinearGradient(gradient, start: CGPoint(x: body.minX, y: body.maxY), end: CGPoint(x: body.maxX, y: body.minY), options: [])
// Soft light from the top.
let shine = CGGradient(colorsSpace: rgb, colors: [color(1, 1, 1, 0.22), color(1, 1, 1, 0)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(shine, start: CGPoint(x: 512, y: body.maxY), end: CGPoint(x: 512, y: 560), options: [])
ctx.restoreGState()

// Film frame: a white rounded strip with sprocket holes along the top and bottom.
let strip = CGRect(x: 214, y: 300, width: 596, height: 424)
ctx.saveGState()
ctx.setShadow(offset: CGSize(width: 0, height: -8), blur: 18, color: color(0.35, 0.05, 0.15, 0.35))
ctx.addPath(CGPath(roundedRect: strip, cornerWidth: 54, cornerHeight: 54, transform: nil))
ctx.setFillColor(color(1, 0.98, 0.95)); ctx.fillPath()
ctx.restoreGState()

let holeW = 46.0, holeH = 34.0, holes = 7
let gap = (strip.width - 2 * 48 - Double(holes) * holeW) / Double(holes - 1)
ctx.setFillColor(color(0.86, 0.3, 0.3))
for row in [strip.maxY - 30 - holeH, strip.minY + 30] {
    for i in 0..<holes {
        let r = CGRect(x: strip.minX + 48 + Double(i) * (holeW + gap), y: row, width: holeW, height: holeH)
        ctx.addPath(CGPath(roundedRect: r, cornerWidth: 9, cornerHeight: 9, transform: nil))
    }
}
ctx.fillPath()

// Picture window inside the frame with the same gradient, darker.
let window = CGRect(x: strip.minX + 40, y: strip.minY + 92, width: strip.width - 80, height: strip.height - 184)
ctx.saveGState()
ctx.addPath(CGPath(roundedRect: window, cornerWidth: 26, cornerHeight: 26, transform: nil)); ctx.clip()
let inner = CGGradient(colorsSpace: rgb, colors: [color(0.55, 0.12, 0.35), color(0.3, 0.06, 0.28)] as CFArray, locations: [0, 1])!
ctx.drawLinearGradient(inner, start: CGPoint(x: window.minX, y: window.maxY), end: CGPoint(x: window.maxX, y: window.minY), options: [])
ctx.restoreGState()

// Play button.
let c = CGPoint(x: 522, y: 512), r = 78.0
let play = CGMutablePath()
play.move(to: CGPoint(x: c.x - r * 0.62, y: c.y + r))
play.addLine(to: CGPoint(x: c.x + r, y: c.y))
play.addLine(to: CGPoint(x: c.x - r * 0.62, y: c.y - r))
play.closeSubpath()
ctx.addPath(play)
ctx.setLineJoin(.round); ctx.setLineWidth(26)
ctx.setFillColor(color(1, 0.85, 0.35)); ctx.setStrokeColor(color(1, 0.85, 0.35))
ctx.drawPath(using: .fillStroke)

let out = URL(fileURLWithPath: CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "Assets/AppIcon-1024.png")
let dest = CGImageDestinationCreateWithURL(out as CFURL, "public.png" as CFString, 1, nil)!
CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
CGImageDestinationFinalize(dest)
print("Wrote \(out.path)")
