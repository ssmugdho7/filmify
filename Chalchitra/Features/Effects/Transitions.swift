import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins

/// Entry transitions, drawn on the incoming layer over whatever is below it. All are Core Image only,
/// so preview, export and frame export look identical.
enum TransitionRenderer {
    /// - Parameter progress: 0...1 over the transition window (values ≥ 1 return the image unchanged).
    static func apply(_ kind: TransitionKind, to image: CIImage, progress: Double, canvas: CGSize) -> CIImage {
        guard kind != .none, progress < 1 else { return image }
        let raw = max(progress, 0)
        let p = Easing.easeOut.apply(raw)
        let e = image.extent
        guard e.width > 0, e.height > 0, !e.isInfinite else { return image }

        func alpha(_ img: CIImage, _ a: Double) -> CIImage {
            img.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: max(min(a, 1), 0))])
        }
        /// Scales/rotates around the layer's center.
        func around(_ m: CGAffineTransform) -> CGAffineTransform {
            CGAffineTransform(translationX: -e.midX, y: -e.midY).concatenating(m)
                .concatenating(CGAffineTransform(translationX: e.midX, y: e.midY))
        }
        func scaled(_ s: Double) -> CIImage {
            let s = max(s, 0.001)
            return image.transformed(by: around(CGAffineTransform(scaleX: s, y: s)))
        }
        func overlay(_ c: CIColor, mode: String) -> CIImage {
            CIImage(color: c).cropped(to: e).applyingFilter(mode, parameters: [kCIInputBackgroundImageKey: image])
                .applyingFilter("CISourceInCompositing", parameters: [kCIInputBackgroundImageKey: image])
        }
        func leak(_ c: CIColor, from corner: CGPoint) -> CIImage {
            let g = CIFilter.radialGradient()
            g.center = corner; g.radius0 = 0; g.radius1 = Float(max(e.width, e.height) * (0.6 + 0.8 * (1 - p)))
            g.color0 = CIColor(red: c.red, green: c.green, blue: c.blue, alpha: 0.85 * (1 - p))
            g.color1 = CIColor(red: c.red, green: c.green, blue: c.blue, alpha: 0)
            return (g.outputImage ?? .empty()).cropped(to: e)
                .applyingFilter("CIScreenBlendMode", parameters: [kCIInputBackgroundImageKey: image])
                .applyingFilter("CISourceInCompositing", parameters: [kCIInputBackgroundImageKey: image])
        }

        switch kind {
        case .none:
            return image
        case .crossfade:
            return alpha(image, p)
        case .slideLeft:
            return image.transformed(by: CGAffineTransform(translationX: canvas.width * (1 - p), y: 0))
        case .slideRight:
            return image.transformed(by: CGAffineTransform(translationX: -canvas.width * (1 - p), y: 0))
        case .slideUp:
            return image.transformed(by: CGAffineTransform(translationX: 0, y: -canvas.height * (1 - p)))
        case .slideDown:
            return image.transformed(by: CGAffineTransform(translationX: 0, y: canvas.height * (1 - p)))
        case .zoomBlur:
            let f = CIFilter.zoomBlur(); f.inputImage = image
            f.center = CGPoint(x: e.midX, y: e.midY); f.amount = Float(40 * (1 - p))
            return alpha(f.outputImage?.cropped(to: e) ?? image, min(p * 2, 1))
        case .whipPan:
            let f = CIFilter.motionBlur(); f.inputImage = image; f.radius = Float(60 * (1 - p)); f.angle = 0
            return (f.outputImage?.cropped(to: e) ?? image)
                .transformed(by: CGAffineTransform(translationX: canvas.width * 0.6 * (1 - p), y: 0))
        case .glitch:
            let jitter = (1 - p) * 40 * (Int(raw * 30).isMultiple(of: 2) ? 1 : -1)
            let red = image.applyingFilter("CIColorMatrix", parameters: [
                "inputGVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: 0, z: 0, w: 0)])
                .transformed(by: CGAffineTransform(translationX: jitter, y: 0))
            return image.applyingFilter("CIAdditionCompositing", parameters: [kCIInputBackgroundImageKey: alpha(red, 0.5 * (1 - p))])
        case .lightLeak:
            let l = CIImage(color: CIColor(red: 1, green: 0.55, blue: 0.2, alpha: 0.6 * (1 - p))).cropped(to: e)
            return l.applyingFilter("CIScreenBlendMode", parameters: [kCIInputBackgroundImageKey: image])
        case .lightLeakPink:
            return leak(CIColor(red: 1, green: 0.35, blue: 0.7), from: CGPoint(x: e.minX, y: e.maxY))
        case .lightLeakBlue:
            return leak(CIColor(red: 0.3, green: 0.6, blue: 1), from: CGPoint(x: e.maxX, y: e.minY))
        case .filmBurn:
            // Hot orange-white bloom that flickers and burns away.
            let flicker = 0.85 + 0.15 * sin(raw * 47)
            let b = leak(CIColor(red: 1, green: 0.45 * flicker, blue: 0.1), from: CGPoint(x: e.minX + e.width * 0.3, y: e.midY))
            return b.applyingFilter("CIColorControls", parameters: [kCIInputBrightnessKey: 0.35 * (1 - p)])
                .applyingFilter("CISourceInCompositing", parameters: [kCIInputBackgroundImageKey: image])
        case .wipeLeft:   // reveals from the right edge towards the left
            return image.cropped(to: CGRect(x: e.maxX - e.width * p, y: e.minY, width: e.width * p, height: e.height))
        case .wipeRight:
            return image.cropped(to: CGRect(x: e.minX, y: e.minY, width: e.width * p, height: e.height))
        case .wipeUp:     // reveals from the bottom up
            return image.cropped(to: CGRect(x: e.minX, y: e.minY, width: e.width, height: e.height * p))
        case .wipeDown:
            return image.cropped(to: CGRect(x: e.minX, y: e.maxY - e.height * p, width: e.width, height: e.height * p))
        case .doors:      // opens from a centre strip outwards
            let w = e.width * p
            return image.cropped(to: CGRect(x: e.midX - w / 2, y: e.minY, width: w, height: e.height))
        case .blinds:
            let n = 8, band = e.height / Double(n)
            var out = CIImage.empty()
            for i in 0..<n {
                let r = CGRect(x: e.minX, y: e.minY + Double(i) * band, width: e.width, height: band * p)
                out = image.cropped(to: r).composited(over: out)
            }
            return out
        case .iris:
            let radius = hypot(e.width, e.height) / 2 * p
            let g = CIFilter.radialGradient()
            g.center = CGPoint(x: e.midX, y: e.midY); g.radius0 = Float(max(radius - 2, 0)); g.radius1 = Float(radius + 2)
            g.color0 = .white; g.color1 = CIColor(red: 0, green: 0, blue: 0, alpha: 0)
            let mask = (g.outputImage ?? .empty()).cropped(to: e)
            return image.applyingFilter("CIBlendWithAlphaMask", parameters: [
                kCIInputBackgroundImageKey: CIImage.empty(), kCIInputMaskImageKey: mask])
        case .zoomIn:
            return alpha(scaled(0.5 + 0.5 * p), p * 1.5)
        case .zoomOut:
            return alpha(scaled(1.6 - 0.6 * p), p * 1.5)
        case .spin:
            let m = CGAffineTransform(rotationAngle: -.pi * (1 - p)).scaledBy(x: max(p, 0.01), y: max(p, 0.01))
            return alpha(image.transformed(by: around(m)), p * 2)
        case .swirl:
            let f = CIFilter.twirlDistortion(); f.inputImage = image
            f.center = CGPoint(x: e.midX, y: e.midY); f.radius = Float(max(e.width, e.height) * 0.6); f.angle = Float(6 * (1 - p))
            return alpha(f.outputImage?.cropped(to: e) ?? image, p * 1.5)
        case .blurIn:
            let blurred = image.clampedToExtent().applyingGaussianBlur(sigma: 30 * (1 - p)).cropped(to: e)
            return alpha(blurred, p * 1.5)
        case .pixelate:
            let f = CIFilter.pixellate(); f.inputImage = image.clampedToExtent()
            f.center = CGPoint(x: e.midX, y: e.midY); f.scale = Float(max(1, 80 * (1 - p)))
            return (f.outputImage ?? image).cropped(to: e)
        case .flash:
            return overlay(CIColor(red: 1, green: 1, blue: 1, alpha: 1 - raw), mode: "CISourceOverCompositing")
        case .dipBlack:
            let k = p
            return image.applyingFilter("CIColorMatrix", parameters: [
                "inputRVector": CIVector(x: k, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: k, z: 0, w: 0),
                "inputBVector": CIVector(x: 0, y: 0, z: k, w: 0)])
        case .cube:
            // The new face turns in from the right like the side of a cube.
            let x0 = e.minX + e.width * (1 - p), d = e.height * 0.18 * (1 - p)
            let f = CIFilter.perspectiveTransform(); f.inputImage = image
            f.topLeft = CGPoint(x: x0, y: e.maxY - d); f.bottomLeft = CGPoint(x: x0, y: e.minY + d)
            f.topRight = CGPoint(x: e.maxX, y: e.maxY); f.bottomRight = CGPoint(x: e.maxX, y: e.minY)
            let shade = 0.55 + 0.45 * p
            return (f.outputImage ?? image).applyingFilter("CIColorMatrix", parameters: [
                "inputRVector": CIVector(x: shade, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: shade, z: 0, w: 0),
                "inputBVector": CIVector(x: 0, y: 0, z: shade, w: 0)])
        case .flip:
            return image.transformed(by: around(CGAffineTransform(scaleX: max(p, 0.01), y: 1)))
        case .rgbSplit:
            let off = 30 * (1 - p)
            func channel(_ r: Double, _ g: Double, _ b: Double, dx: Double) -> CIImage {
                image.applyingFilter("CIColorMatrix", parameters: [
                    "inputRVector": CIVector(x: r, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: g, z: 0, w: 0),
                    "inputBVector": CIVector(x: 0, y: 0, z: b, w: 0)])
                    .transformed(by: CGAffineTransform(translationX: dx, y: 0))
            }
            let rr = channel(1, 0, 0, dx: -off), gg = channel(0, 1, 0, dx: 0), bb = channel(0, 0, 1, dx: off)
            let sum = rr.applyingFilter("CIAdditionCompositing", parameters: [kCIInputBackgroundImageKey: gg])
                .applyingFilter("CIAdditionCompositing", parameters: [kCIInputBackgroundImageKey: bb])
            return alpha(sum.cropped(to: e.insetBy(dx: -off, dy: 0)), min(raw * 3, 1))
        case .bounceIn:
            // Ease-out-back: overshoots then settles.
            let c1 = 1.70158, c3 = c1 + 1, t = raw - 1
            let s = 1 + c3 * t * t * t + c1 * t * t
            return alpha(scaled(s), raw * 3)
        case .rollIn:
            let m = CGAffineTransform(translationX: -canvas.width * 0.5 * (1 - p), y: 0)
                .concatenating(CGAffineTransform(rotationAngle: .pi / 2 * (1 - p)))
            return alpha(image.transformed(by: around(m)), p * 1.5)
        }
    }
}
