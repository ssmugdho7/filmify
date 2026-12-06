import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import AppKit

enum ChromaKeyFilter {
    private static var cache: [ChromaKey: Data] = [:]
    private static let lock = NSLock()
    private static let size = 64

    static func apply(_ key: ChromaKey, to image: CIImage) -> CIImage {
        let filter = CIFilter.colorCubeWithColorSpace()
        filter.cubeDimension = Float(size)
        filter.cubeData = cube(for: key)
        filter.colorSpace = CGColorSpace(name: CGColorSpace.sRGB)
        filter.inputImage = image
        return filter.outputImage ?? image
    }

    private static func hue(_ r: Double, _ g: Double, _ b: Double) -> (h: Double, s: Double) {
        let mx = max(r, g, b), mn = min(r, g, b), d = mx - mn
        guard d > 0 else { return (0, 0) }
        var h: Double
        if mx == r { h = (g - b) / d } else if mx == g { h = 2 + (b - r) / d } else { h = 4 + (r - g) / d }
        h /= 6; if h < 0 { h += 1 }
        return (h, mx == 0 ? 0 : d / mx)
    }

    private static func cube(for key: ChromaKey) -> Data {
        lock.lock(); defer { lock.unlock() }
        if let d = cache[key] { return d }
        let keyHue = hue(key.keyColor.r, key.keyColor.g, key.keyColor.b).h
        var data = [Float](repeating: 0, count: size * size * size * 4)
        var i = 0
        for b in 0..<size { for g in 0..<size { for r in 0..<size {
            let rf = Double(r) / Double(size - 1), gf = Double(g) / Double(size - 1), bf = Double(b) / Double(size - 1)
            let (h, s) = hue(rf, gf, bf)
            var dist = abs(h - keyHue); dist = min(dist, 1 - dist)
            var alpha = 1.0
            if s > 0.25 {
                let inner = key.tolerance * 0.5, outer = inner + max(key.softness * 0.5, 0.001)
                if dist < inner { alpha = 0 } else if dist < outer { alpha = (dist - inner) / (outer - inner) }
            }
            // simple spill suppression for green/blue keys
            var gg = gf
            if alpha < 1 || dist < key.tolerance { gg = min(gf, max(rf, bf)) }
            data[i] = Float(rf * alpha); data[i + 1] = Float(gg * alpha); data[i + 2] = Float(bf * alpha); data[i + 3] = Float(alpha)
            i += 4
        }}}
        let d = data.withUnsafeBufferPointer { Data(buffer: $0) }
        cache[key] = d
        return d
    }
}

enum ColorFilter {
    static let presets: [(nameKey: String, filter: String?)] = [
        ("color.none", nil), ("color.chrome", "CIPhotoEffectChrome"), ("color.fade", "CIPhotoEffectFade"),
        ("color.instant", "CIPhotoEffectInstant"), ("color.mono", "CIPhotoEffectMono"),
        ("color.noir", "CIPhotoEffectNoir"), ("color.process", "CIPhotoEffectProcess"),
        ("color.transfer", "CIPhotoEffectTransfer"), ("color.sepia", "CISepiaTone"),
    ]

    static func apply(_ adj: ColorAdjust, to image: CIImage) -> CIImage {
        var out = image.applyingFilter("CIColorControls", parameters: [
            kCIInputBrightnessKey: adj.brightness, kCIInputContrastKey: adj.contrast,
            kCIInputSaturationKey: adj.saturation])
        if let name = adj.filter, let f = CIFilter(name: name) {
            f.setValue(out, forKey: kCIInputImageKey)
            out = f.outputImage ?? out
        }
        return out
    }
}

enum ShapeRenderer {
    static func image(_ shape: ShapeLayer) -> CIImage {
        let size = CGSize(width: shape.size.width, height: shape.size.height)
        let inset = shape.strokeWidth / 2
        let rect = CGRect(origin: .zero, size: size).insetBy(dx: inset, dy: inset)
        let path: NSBezierPath
        switch shape.kind {
        case .rectangle: path = NSBezierPath(rect: rect)
        case .roundedRect: path = NSBezierPath(roundedRect: rect, xRadius: min(size.width, size.height) * 0.15, yRadius: min(size.width, size.height) * 0.15)
        case .circle: path = NSBezierPath(ovalIn: rect)
        case .line:
            path = NSBezierPath(); path.move(to: CGPoint(x: rect.minX, y: rect.midY)); path.line(to: CGPoint(x: rect.maxX, y: rect.midY))
        case .arrow:
            path = NSBezierPath()
            let shaft = rect.height * 0.3, head = rect.width * 0.3
            path.move(to: CGPoint(x: rect.minX, y: rect.midY - shaft / 2))
            path.line(to: CGPoint(x: rect.maxX - head, y: rect.midY - shaft / 2))
            path.line(to: CGPoint(x: rect.maxX - head, y: rect.minY))
            path.line(to: CGPoint(x: rect.maxX, y: rect.midY))
            path.line(to: CGPoint(x: rect.maxX - head, y: rect.maxY))
            path.line(to: CGPoint(x: rect.maxX - head, y: rect.midY + shaft / 2))
            path.line(to: CGPoint(x: rect.minX, y: rect.midY + shaft / 2))
            path.close()
        case .star:
            path = NSBezierPath()
            let c = CGPoint(x: rect.midX, y: rect.midY), R = min(rect.width, rect.height) / 2, r = R * 0.45
            for i in 0..<10 {
                let a = Double(i) * .pi / 5 + .pi / 2, rad = i.isMultiple(of: 2) ? R : r
                let p = CGPoint(x: c.x + cos(a) * rad, y: c.y + sin(a) * rad)
                i == 0 ? path.move(to: p) : path.line(to: p)
            }
            path.close()
        }
        guard let ctx = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
                                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
        else { return .empty() }
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
        if let fill = shape.fill, shape.kind != .line { fill.nsColor.setFill(); path.fill() }
        if let stroke = shape.stroke ?? (shape.kind == .line ? shape.fill : nil) {
            stroke.nsColor.setStroke(); path.lineWidth = max(shape.strokeWidth, shape.kind == .line ? 8 : 0); path.stroke()
        }
        NSGraphicsContext.restoreGraphicsState()
        return ctx.makeImage().map { CIImage(cgImage: $0) } ?? .empty()
    }
}

enum TransitionRenderer {
    /// Applies an entry transition to a layer. `progress` 0...1 over the transition window.
    static func apply(_ kind: TransitionKind, to image: CIImage, progress: Double, canvas: CGSize) -> CIImage {
        guard kind != .none, progress < 1 else { return image }
        let p = Easing.easeOut.apply(max(progress, 0))
        func alpha(_ img: CIImage, _ a: Double) -> CIImage {
            img.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: a)])
        }
        switch kind {
        case .none: return image
        case .crossfade: return alpha(image, p)
        case .slideLeft: return image.transformed(by: CGAffineTransform(translationX: canvas.width * (1 - p), y: 0))
        case .slideUp: return image.transformed(by: CGAffineTransform(translationX: 0, y: -canvas.height * (1 - p)))
        case .zoomBlur:
            let f = CIFilter.zoomBlur(); f.inputImage = image
            f.center = CGPoint(x: image.extent.midX, y: image.extent.midY); f.amount = Float(40 * (1 - p))
            return alpha(f.outputImage?.cropped(to: image.extent) ?? image, min(p * 2, 1))
        case .whipPan:
            let f = CIFilter.motionBlur(); f.inputImage = image; f.radius = Float(60 * (1 - p)); f.angle = 0
            return (f.outputImage?.cropped(to: image.extent) ?? image)
                .transformed(by: CGAffineTransform(translationX: canvas.width * 0.6 * (1 - p), y: 0))
        case .glitch:
            let jitter = (1 - p) * 40 * (Int(progress * 30).isMultiple(of: 2) ? 1 : -1)
            let red = image.applyingFilter("CIColorMatrix", parameters: [
                "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0)])
                .transformed(by: CGAffineTransform(translationX: jitter, y: 0))
            return image.applyingFilter("CIAdditionCompositing", parameters: [kCIInputBackgroundImageKey: alpha(red, 0.5 * (1 - p))])
        case .lightLeak:
            let leak = CIImage(color: CIColor(red: 1, green: 0.55, blue: 0.2, alpha: 0.6 * (1 - p))).cropped(to: image.extent)
            return leak.applyingFilter("CIScreenBlendMode", parameters: [kCIInputBackgroundImageKey: image])
        }
    }
}
