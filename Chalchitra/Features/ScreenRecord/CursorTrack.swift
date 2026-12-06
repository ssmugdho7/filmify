import Foundation
import CoreImage

struct CursorSample: Codable, Hashable { var t: Double; var x: Double; var y: Double }   // normalized, top-left origin
struct ClickEvent: Codable, Hashable, Identifiable {
    var id = UUID(); var t: Double; var x: Double; var y: Double
    var zoomEnabled = true
}

struct CursorTrack: Codable, Hashable {
    var samples: [CursorSample] = []
    var clicks: [ClickEvent] = []

    func position(at t: Double) -> CGPoint? {
        guard let i = samples.firstIndex(where: { $0.t >= t }) else { return samples.last.map { CGPoint(x: $0.x, y: $0.y) } }
        if i == 0 { return CGPoint(x: samples[0].x, y: samples[0].y) }
        let a = samples[i - 1], b = samples[i]
        let p = (t - a.t) / max(b.t - a.t, 0.0001)
        return CGPoint(x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p)
    }
}

struct CursorFX: Codable, Hashable {
    enum Highlight: String, Codable, CaseIterable { case none, glow, ring }
    enum ClickStyle: String, Codable, CaseIterable { case none, ripple, pulse, spotlight }
    var highlight: Highlight = .ring
    var highlightColor = RGBA(r: 1, g: 0.85, b: 0.1, a: 0.85)
    var click: ClickStyle = .ripple
    var autoZoom = true
    var zoomAmount: Double = 1.8
}

/// Post-recording cursor effects drawn on top of a screen-recording frame (in the frame's own pixel space).
enum CursorFXRenderer {
    static func apply(_ fx: CursorFX, track: CursorTrack, to frame: CIImage, localTime t: Double) -> CIImage {
        let e = frame.extent
        func px(_ p: CGPoint) -> CGPoint { CGPoint(x: e.minX + p.x * e.width, y: e.minY + (1 - p.y) * e.height) }
        var out = frame
        let r = min(e.width, e.height) * 0.025

        if fx.click == .spotlight, let pos = track.position(at: t) {
            let c = px(pos)
            let mask = CIFilter(name: "CIRadialGradient", parameters: [
                "inputCenter": CIVector(cgPoint: c), "inputRadius0": r * 4, "inputRadius1": r * 5,
                "inputColor0": CIColor(red: 0, green: 0, blue: 0, alpha: 0), "inputColor1": CIColor(red: 0, green: 0, blue: 0, alpha: 0.6),
            ])!.outputImage!.cropped(to: e)
            out = mask.composited(over: out)
        }
        if fx.highlight != .none, let pos = track.position(at: t) {
            let c = px(pos)
            let color = CIColor(cgColor: fx.highlightColor.cgColor)
            let mark = fx.highlight == .glow
                ? disc(center: c, radius: r * 1.4, color: color)               // soft filled glow
                : ring(center: c, inner: r * 0.8, outer: r * 1.4, color: color) // ring, cursor stays visible
            out = mark.composited(over: out)
        }
        if fx.click == .ripple || fx.click == .pulse {
            for click in track.clicks where t >= click.t && t < click.t + 0.6 {
                let p = (t - click.t) / 0.6
                let c = px(CGPoint(x: click.x, y: click.y))
                let radius = fx.click == .ripple ? r * (1 + 3 * p) : r * (1.5 + 0.5 * sin(p * .pi * 4))
                let white = CIColor(red: 1, green: 1, blue: 1, alpha: 1 - p)
                out = ring(center: c, inner: radius * 0.8, outer: radius, color: white).composited(over: out)
            }
        }
        if fx.autoZoom { out = autoZoom(out, fx: fx, track: track, t: t) }
        return out.cropped(to: e)
    }

    /// A soft-edged ring: transparent inside and outside, `color` between `inner` and `outer`.
    static func ring(center c: CGPoint, inner: Double, outer: Double, color: CIColor) -> CIImage {
        let mid = (inner + outer) / 2
        let clear = CIColor(red: color.red, green: color.green, blue: color.blue, alpha: 0)
        let rise = CIFilter(name: "CIRadialGradient", parameters: [
            "inputCenter": CIVector(cgPoint: c), "inputRadius0": inner, "inputRadius1": mid,
            "inputColor0": clear, "inputColor1": color])!.outputImage!
        let fall = CIFilter(name: "CIRadialGradient", parameters: [
            "inputCenter": CIVector(cgPoint: c), "inputRadius0": mid, "inputRadius1": outer,
            "inputColor0": CIColor(red: 1, green: 1, blue: 1, alpha: 1), "inputColor1": CIColor(red: 1, green: 1, blue: 1, alpha: 0)])!.outputImage!
        let box = CGRect(x: c.x - outer, y: c.y - outer, width: outer * 2, height: outer * 2)
        // Keep the rising edge only where the falling mask is opaque.
        return rise.applyingFilter("CISourceInCompositing", parameters: [kCIInputBackgroundImageKey: fall]).cropped(to: box)
    }

    /// A filled disc that fades out at the edge.
    static func disc(center c: CGPoint, radius: Double, color: CIColor) -> CIImage {
        CIFilter(name: "CIRadialGradient", parameters: [
            "inputCenter": CIVector(cgPoint: c), "inputRadius0": radius * 0.3, "inputRadius1": radius,
            "inputColor0": color, "inputColor1": CIColor(red: color.red, green: color.green, blue: color.blue, alpha: 0)])!
            .outputImage!.cropped(to: CGRect(x: c.x - radius, y: c.y - radius, width: radius * 2, height: radius * 2))
    }

    /// Zooms toward recent clicks: ease in over 0.4s, hold 1.2s while following the cursor, ease out over 0.5s.
    private static func autoZoom(_ img: CIImage, fx: CursorFX, track: CursorTrack, t: Double) -> CIImage {
        guard let click = track.clicks.last(where: { $0.zoomEnabled && $0.t <= t && t < $0.t + 2.1 }) else { return img }
        let dt = t - click.t
        let amount: Double = dt < 0.4 ? Easing.easeInOut.apply(dt / 0.4) : dt < 1.6 ? 1 : 1 - Easing.easeInOut.apply((dt - 1.6) / 0.5)
        let z = 1 + (fx.zoomAmount - 1) * amount
        let focus = track.position(at: t) ?? CGPoint(x: click.x, y: click.y)
        let e = img.extent
        let fx = e.minX + focus.x * e.width, fy = e.minY + (1 - focus.y) * e.height
        // keep the zoomed frame covering the canvas
        let cx = min(max(fx, e.minX + e.width / (2 * z)), e.maxX - e.width / (2 * z))
        let cy = min(max(fy, e.minY + e.height / (2 * z)), e.maxY - e.height / (2 * z))
        let m = CGAffineTransform(translationX: -cx, y: -cy).concatenating(CGAffineTransform(scaleX: z, y: z))
            .concatenating(CGAffineTransform(translationX: e.midX, y: e.midY))
        return img.transformed(by: m).cropped(to: e)
    }
}
