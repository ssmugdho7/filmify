import AppKit
import CoreImage

extension RGBA { var nsColor: NSColor { NSColor(red: r, green: g, blue: b, alpha: a) } }

enum TextRasterizer {
    static func font(_ name: String, size: Double) -> NSFont {
        FontLibrary.font(name, size: size) ?? .systemFont(ofSize: size, weight: .bold)
    }

    static func attributes(font: NSFont, color: RGBA, stroke: RGBA?, strokeWidth: Double,
                           shadow: Bool = false) -> [NSAttributedString.Key: Any] {
        let para = NSMutableParagraphStyle()
        para.alignment = .center
        para.lineBreakMode = .byWordWrapping
        var attrs: [NSAttributedString.Key: Any] = [.font: font, .foregroundColor: color.nsColor, .paragraphStyle: para]
        if let stroke, strokeWidth > 0 {
            attrs[.strokeColor] = stroke.nsColor
            attrs[.strokeWidth] = -(strokeWidth / font.pointSize * 100)   // negative = fill + stroke
        }
        if shadow {
            let s = NSShadow()
            s.shadowColor = NSColor.black.withAlphaComponent(0.7)
            s.shadowBlurRadius = font.pointSize * 0.12
            s.shadowOffset = NSSize(width: 0, height: -font.pointSize * 0.05)
            attrs[.shadow] = s
        }
        return attrs
    }

    static func image(_ text: String, font name: String, size: Double, color: RGBA,
                      stroke: RGBA?, strokeWidth: Double, box: RGBA?, maxWidth: Double = 1800) -> CIImage {
        let f = font(name, size: size)
        let str = NSAttributedString(string: text, attributes: attributes(font: f, color: color, stroke: stroke, strokeWidth: strokeWidth))
        return image(str, box: box, maxWidth: maxWidth)
    }

    static func image(_ str: NSAttributedString, box: RGBA?, maxWidth: Double, cornerRadius: Double = 16) -> CIImage {
        let bounds = str.boundingRect(with: NSSize(width: maxWidth, height: 10_000),
                                      options: [.usesLineFragmentOrigin, .usesFontLeading])
        var maxStroke: CGFloat = 0
        str.enumerateAttribute(.strokeWidth, in: NSRange(location: 0, length: str.length)) { v, range, _ in
            guard let w = (v as? NSNumber)?.doubleValue,
                  let f = str.attribute(.font, at: range.location, effectiveRange: nil) as? NSFont else { return }
            maxStroke = max(maxStroke, abs(w) / 100 * f.pointSize)
        }
        let pad: CGFloat = (box == nil ? 12 : 28) + maxStroke
        let size = CGSize(width: ceil(bounds.width + pad * 2), height: ceil(bounds.height + pad * 2))
        guard size.width > 1, size.height > 1,
              let ctx = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return .empty() }
        let gc = NSGraphicsContext(cgContext: ctx, flipped: false)
        NSGraphicsContext.saveGraphicsState()
        NSGraphicsContext.current = gc
        if let box {
            box.nsColor.setFill()
            NSBezierPath(roundedRect: CGRect(origin: .zero, size: size), xRadius: cornerRadius, yRadius: cornerRadius).fill()
        }
        let rect = CGRect(x: pad, y: pad, width: bounds.width, height: bounds.height)
        let (strokePass, fillPass) = outlinePasses(str)
        if let strokePass {
            // Outline first, fill on top, so thick outlines never eat into the letters,
            // and round joins so sharp corners (M, V, A) don't grow spikes.
            ctx.setLineJoin(.round); ctx.setLineCap(.round)
            strokePass.draw(with: rect, options: [.usesLineFragmentOrigin, .usesFontLeading])
        }
        fillPass.draw(with: rect, options: [.usesLineFragmentOrigin, .usesFontLeading])
        NSGraphicsContext.restoreGraphicsState()
        guard let cg = ctx.makeImage() else { return .empty() }
        return CIImage(cgImage: cg)
    }
}

extension TextRasterizer {
    /// Splits text with an outline into an outline-only pass (twice the width, so the half outside
    /// the glyph has the requested thickness) and a fill pass without outline. Text without an
    /// outline returns (nil, original).
    static func outlinePasses(_ str: NSAttributedString) -> (NSAttributedString?, NSAttributedString) {
        let all = NSRange(location: 0, length: str.length)
        var hasStroke = false
        str.enumerateAttribute(.strokeWidth, in: all) { v, _, _ in
            if let w = (v as? NSNumber)?.doubleValue, w != 0 { hasStroke = true }
        }
        guard hasStroke else { return (nil, str) }
        let stroke = NSMutableAttributedString(attributedString: str)
        let fill = NSMutableAttributedString(attributedString: str)
        str.enumerateAttribute(.strokeWidth, in: all) { v, range, _ in
            guard let w = (v as? NSNumber)?.doubleValue, w != 0 else {
                stroke.addAttribute(.foregroundColor, value: NSColor.clear, range: range)   // no outline here
                return
            }
            stroke.addAttribute(.strokeWidth, value: abs(w) * 2, range: range)          // positive = outline only
            fill.removeAttribute(.strokeWidth, range: range)
            fill.removeAttribute(.strokeColor, range: range)
            fill.removeAttribute(.shadow, range: range)                                  // the outline casts it
        }
        return (stroke, fill)
    }
}

enum TextAnimator {
    static func visibleText(_ layer: TextLayer, localTime t: Double) -> String {
        switch layer.animation {
        case .typewriter:
            let n = Int(t * 18)                       // characters per second
            return String(layer.text.prefix(max(n, 0)))
        case .wordByWord:
            let words = layer.text.split(separator: " ")
            return words.prefix(max(Int(t * 3) + 1, 1)).joined(separator: " ")
        default:
            return layer.text
        }
    }

    /// Entry animations over the first 0.6s. Output stays centered on the original extent's center.
    static func animate(_ image: CIImage, animation: TextAnimation, localTime t: Double) -> CIImage {
        let p = min(max(t / 0.6, 0), 1)
        let e = image.extent
        func around(_ m: CGAffineTransform) -> CGAffineTransform {
            CGAffineTransform(translationX: -e.midX, y: -e.midY).concatenating(m)
                .concatenating(CGAffineTransform(translationX: e.midX, y: e.midY))
        }
        func alpha(_ img: CIImage, _ a: Double) -> CIImage {
            img.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: a)])
        }
        switch animation {
        case .none, .typewriter, .wordByWord:
            return image
        case .fadeUp:
            let ease = Easing.easeOut.apply(p)
            return alpha(image.transformed(by: CGAffineTransform(translationX: 0, y: -60 * (1 - ease))), ease)
        case .popIn:
            let s = p < 0.7 ? Easing.easeOut.apply(p / 0.7) * 1.15 : 1.15 - 0.15 * ((p - 0.7) / 0.3)
            return alpha(image.transformed(by: around(CGAffineTransform(scaleX: max(s, 0.01), y: max(s, 0.01)))), min(p * 3, 1))
        case .slideIn:
            let ease = Easing.easeOut.apply(p)
            return alpha(image.transformed(by: CGAffineTransform(translationX: -400 * (1 - ease), y: 0)), ease)
        case .bounce:
            let y = abs(sin(p * .pi * 2.5)) * 80 * (1 - p)
            return image.transformed(by: CGAffineTransform(translationX: 0, y: y))
        case .glow:
            let pulse = 6 + 6 * sin(t * 4)
            let glow = image.applyingGaussianBlur(sigma: pulse).cropped(to: e.insetBy(dx: -40, dy: -40))
            return image.composited(over: glow)
        case .slam:      // drops in from very large and lands hard
            let s = 1 + 2.5 * pow(1 - Easing.easeIn.apply(p), 2)
            return alpha(image.transformed(by: around(CGAffineTransform(scaleX: s, y: s))), min(p * 2.5, 1))
        case .blurIn:
            let blurred = image.clampedToExtent().applyingGaussianBlur(sigma: 24 * (1 - p)).cropped(to: e.insetBy(dx: -30, dy: -30))
            return alpha(blurred, Easing.easeOut.apply(p))
        case .slideUp:
            let ease = Easing.easeOut.apply(p)
            return alpha(image.transformed(by: CGAffineTransform(translationX: 0, y: -240 * (1 - ease))), ease)
        case .spinIn:
            let ease = Easing.easeOut.apply(p)
            let m = CGAffineTransform(rotationAngle: -.pi * (1 - ease)).scaledBy(x: max(ease, 0.01), y: max(ease, 0.01))
            return alpha(image.transformed(by: around(m)), ease)
        case .wipe:      // reveals left to right
            let ease = Easing.easeInOut.apply(p)
            return image.cropped(to: CGRect(x: e.minX, y: e.minY, width: e.width * ease, height: e.height))
        case .flicker:   // neon sign switching on
            let on: [Double] = [0, 1, 0, 0, 1, 0.3, 1, 1]
            return alpha(image, p >= 1 ? 1 : on[min(Int(p * Double(on.count)), on.count - 1)])
        }
    }
}

enum CaptionRasterizer {
    static func image(cue: CaptionCue, time: Double, style: CaptionStyle, scale: Double, maxWidth: Double) -> CIImage {
        let font = TextRasterizer.font(style.fontName, size: style.fontSize * scale)
        let activeIndex = cue.words.lastIndex(where: { time >= $0.start }) ?? 0
        let words: [(String, Bool)]
        switch style.mode {
        case .wholeLine:
            words = cue.words.map { ($0.text, false) }
        case .highlightActive:
            words = cue.words.enumerated().map { ($1.text, $0 == activeIndex) }
        case .revealWords:
            words = cue.words.prefix(activeIndex + 1).map { ($0.text, false) }
        case .oneWord:
            words = [(cue.words[activeIndex].text, true)]
        }
        let out = NSMutableAttributedString()
        for (i, (w, active)) in words.enumerated() {
            let text = (style.uppercase ? w.uppercased() : w) + (i < words.count - 1 ? " " : "")
            let attrs = TextRasterizer.attributes(font: font, color: active ? style.activeColor : style.textColor,
                                                  stroke: style.strokeColor, strokeWidth: style.strokeWidth * scale,
                                                  shadow: style.shadow)
            out.append(NSAttributedString(string: text, attributes: attrs))
        }
        var img = TextRasterizer.image(out, box: style.boxColor, maxWidth: maxWidth)
        if style.id == .bounce, let w = cue.words[safe: activeIndex] {
            let p = min(max((time - w.start) / 0.18, 0), 1)
            let s = 0.6 + 0.4 * Easing.easeOut.apply(p)
            let e = img.extent
            img = img.transformed(by: CGAffineTransform(translationX: -e.midX, y: -e.midY)
                .concatenating(CGAffineTransform(scaleX: s, y: s))
                .concatenating(CGAffineTransform(translationX: e.midX, y: e.midY)))
        }
        return img
    }
}

extension Array {
    subscript(safe i: Int) -> Element? { indices.contains(i) ? self[i] : nil }
}
