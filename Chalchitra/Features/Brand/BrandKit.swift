import Foundation
import CoreImage
import AppKit

/// The user's brand: logo, colours, fonts, call to action and contact line. Saved once per Mac user
/// and used by "Add logo" and by every template.
struct BrandKit: Codable, Equatable {
    enum Role: Int, CaseIterable { case primary, secondary, accent, dark, light }

    var name = ""
    /// File name of the logo inside the brand folder (copied there so the original can move).
    var logoFile: String? = nil
    var colors: [RGBA] = [RGBA(r: 0.96, g: 0.33, b: 0.2), RGBA(r: 0.98, g: 0.75, b: 0.18),
                          RGBA(r: 0.16, g: 0.55, b: 0.98), RGBA(r: 0.07, g: 0.07, b: 0.1), .white]
    var headingFont = "Hind Siliguri Bold"
    var bodyFont = "Hind Siliguri"
    var cta = "Order now · এখনই অর্ডার করুন"
    var handle = ""
    var website = ""
    var phone = ""

    func color(_ role: Role) -> RGBA { colors.indices.contains(role.rawValue) ? colors[role.rawValue] : BrandKit().colors[role.rawValue] }

    /// One line for end cards: "@handle · site.com · 01700…".
    var contactLine: String { [handle, website, phone].filter { !$0.isEmpty }.joined(separator: "  ·  ") }
}

final class BrandKitStore: ObservableObject {
    static let shared = BrandKitStore(folder: BrandKitStore.defaultFolder)

    static var defaultFolder: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Chalchitra Studio/Brand", isDirectory: true)
    }

    let folder: URL
    @Published var kit: BrandKit { didSet { if kit != oldValue { save() } } }

    init(folder: URL) {
        self.folder = folder
        let url = folder.appendingPathComponent("brand.json")
        kit = (try? JSONDecoder().decode(BrandKit.self, from: Data(contentsOf: url))) ?? BrandKit()
    }

    var logoURL: URL? {
        guard let f = kit.logoFile else { return nil }
        let u = folder.appendingPathComponent(f)
        return FileManager.default.fileExists(atPath: u.path) ? u : nil
    }

    func save() {
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        if let d = try? JSONEncoder().encode(kit) { try? d.write(to: folder.appendingPathComponent("brand.json")) }
    }

    /// Copies the picked image into the brand folder so projects keep working if the original is moved.
    func setLogo(from source: URL) throws {
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let name = "logo-\(UUID().uuidString.prefix(8)).\(source.pathExtension.isEmpty ? "png" : source.pathExtension.lowercased())"
        let dest = folder.appendingPathComponent(name)
        try FileManager.default.copyItem(at: source, to: dest)
        if let old = logoURL { try? FileManager.default.removeItem(at: old) }
        kit.logoFile = name
    }

    func removeLogo() {
        if let old = logoURL { try? FileManager.default.removeItem(at: old) }
        kit.logoFile = nil
    }
}

/// A logo or watermark pinned to a corner, with an animated intro and outro.
struct LogoLayer: Codable, Hashable {
    enum Corner: String, Codable, CaseIterable { case topLeft, topRight, bottomLeft, bottomRight, center }
    enum Motion: String, Codable, CaseIterable { case none, fade, pop, slide, spin }

    var mediaID: UUID
    var corner: Corner = .topRight
    /// Logo width as a fraction of the canvas's shorter side.
    var size: Double = 0.16
    /// Distance from the edges as a fraction of the shorter side.
    var margin: Double = 0.04
    var opacity: Double = 1
    var intro: Motion = .pop
    var outro: Motion = .fade

    static func watermark(_ id: UUID) -> LogoLayer {
        LogoLayer(mediaID: id, corner: .bottomRight, size: 0.12, margin: 0.03, opacity: 0.55, intro: .none, outro: .none)
    }
}

enum LogoRenderer {
    static let motionLength = 0.6

    static func image(_ logo: LogoLayer, source: CIImage, localTime t: Double, clipDuration: Double, canvas: CGSize) -> CIImage {
        let e = source.extent
        guard e.width > 0, e.height > 0, !e.isInfinite else { return .empty() }
        let short = min(canvas.width, canvas.height)
        let w = short * logo.size, s = w / e.width, h = e.height * s
        let m = short * logo.margin
        let center: CGPoint
        switch logo.corner {
        case .topLeft: center = CGPoint(x: m + w / 2, y: canvas.height - m - h / 2)
        case .topRight: center = CGPoint(x: canvas.width - m - w / 2, y: canvas.height - m - h / 2)
        case .bottomLeft: center = CGPoint(x: m + w / 2, y: m + h / 2)
        case .bottomRight: center = CGPoint(x: canvas.width - m - w / 2, y: m + h / 2)
        case .center: center = CGPoint(x: canvas.width / 2, y: canvas.height / 2)
        }

        // 0 = hidden, 1 = fully in. Intro at the start, outro at the end.
        let inP = logo.intro == .none ? 1 : min(max(t / motionLength, 0), 1)
        let outP = logo.outro == .none ? 1 : min(max((clipDuration - t) / motionLength, 0), 1)
        let (motion, p) = inP < outP ? (logo.intro, inP) : (logo.outro, outP)
        let ease = Easing.easeOut.apply(p)

        var scale = 1.0, rotation = 0.0, alpha = logo.opacity, dx = 0.0, dy = 0.0
        switch motion {
        case .none: break
        case .fade: alpha *= ease
        case .pop:
            let c1 = 1.70158, c3 = c1 + 1, x = p - 1
            scale = max(1 + c3 * x * x * x + c1 * x * x, 0.001); alpha *= min(p * 3, 1)
        case .slide:
            let dist = w + m * 2
            switch logo.corner {
            case .topLeft, .bottomLeft: dx = -dist * (1 - ease)
            case .topRight, .bottomRight: dx = dist * (1 - ease)
            case .center: dy = -short * 0.3 * (1 - ease)
            }
            alpha *= ease
        case .spin:
            rotation = -2 * .pi * (1 - ease); scale = max(ease, 0.001); alpha *= ease
        }

        var tr = CGAffineTransform(translationX: -e.midX, y: -e.midY)
        tr = tr.concatenating(CGAffineTransform(scaleX: s * scale, y: s * scale))
        tr = tr.concatenating(CGAffineTransform(rotationAngle: rotation))
        tr = tr.concatenating(CGAffineTransform(translationX: center.x + dx, y: center.y + dy))
        var out = source.transformed(by: tr)
        if alpha < 1 {
            out = out.applyingFilter("CIColorMatrix", parameters: ["inputAVector": CIVector(x: 0, y: 0, z: 0, w: max(alpha, 0))])
        }
        return out
    }
}
