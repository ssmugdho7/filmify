import Foundation
import CoreGraphics

/// How a project made in one shape is fitted into another (e.g. a 16:9 project exported as a 9:16 Reel).
enum ReframeMode: String, Codable, CaseIterable, Identifiable {
    case blurFill, fit, fill
    var id: String { rawValue }
    var titleKey: String { "reframe.\(rawValue)" }
}

struct OutputSpec: Hashable {
    var size: CGSize
    var fps: Int
    var reframe: ReframeMode = .blurFill
}

/// Export targets for each platform. Sizes and limits follow each platform's published upload guidance
/// as of late 2026; limits only produce a warning, never block an export.
struct PlatformPreset: Identifiable, Hashable {
    var id: String
    var name: String
    var icon: String                // SF Symbol
    var width: Int
    var height: Int
    var fps: Int = 30
    var videoBitrateMbps: Double
    var maxSeconds: Double? = nil
    var codec: Codec = .h264
    var safeTop: Double = 0         // fraction of height covered by platform UI
    var safeBottom: Double = 0

    enum Codec: String, CaseIterable { case h264 = "H.264", hevc = "HEVC" }

    var size: CGSize { CGSize(width: width, height: height) }
    var ratioLabel: String {
        func gcd(_ a: Int, _ b: Int) -> Int { b == 0 ? a : gcd(b, a % b) }
        let g = gcd(width, height)
        return "\(width / g):\(height / g)"
    }

    static let all: [PlatformPreset] = [
        PlatformPreset(id: "youtube-1080", name: "YouTube 1080p", icon: "play.rectangle.fill", width: 1920, height: 1080, videoBitrateMbps: 12),
        PlatformPreset(id: "youtube-4k", name: "YouTube 4K", icon: "play.rectangle.fill", width: 3840, height: 2160, videoBitrateMbps: 45, codec: .hevc),
        PlatformPreset(id: "youtube-shorts", name: "YouTube Shorts", icon: "bolt.horizontal.fill", width: 1080, height: 1920, videoBitrateMbps: 10, maxSeconds: 180, safeTop: 0.08, safeBottom: 0.2),
        PlatformPreset(id: "fb-reels", name: "Facebook Reels", icon: "film.stack", width: 1080, height: 1920, videoBitrateMbps: 10, maxSeconds: 90, safeTop: 0.14, safeBottom: 0.35),
        PlatformPreset(id: "fb-feed", name: "Facebook Feed 4:5", icon: "rectangle.portrait", width: 1080, height: 1350, videoBitrateMbps: 8),
        PlatformPreset(id: "fb-landscape", name: "Facebook 16:9", icon: "rectangle", width: 1920, height: 1080, videoBitrateMbps: 10),
        PlatformPreset(id: "ig-reels", name: "Instagram Reels", icon: "camera.fill", width: 1080, height: 1920, videoBitrateMbps: 10, maxSeconds: 180, safeTop: 0.14, safeBottom: 0.35),
        PlatformPreset(id: "ig-feed", name: "Instagram Feed 4:5", icon: "camera", width: 1080, height: 1350, videoBitrateMbps: 8),
        PlatformPreset(id: "ig-square", name: "Instagram Square", icon: "square", width: 1080, height: 1080, videoBitrateMbps: 8),
        PlatformPreset(id: "tiktok", name: "TikTok", icon: "music.note", width: 1080, height: 1920, videoBitrateMbps: 10, maxSeconds: 600, safeTop: 0.1, safeBottom: 0.3),
        PlatformPreset(id: "whatsapp-status", name: "WhatsApp Status", icon: "message.fill", width: 1080, height: 1920, videoBitrateMbps: 5, maxSeconds: 90),
        PlatformPreset(id: "linkedin", name: "LinkedIn", icon: "briefcase.fill", width: 1920, height: 1080, videoBitrateMbps: 10, maxSeconds: 600),
        PlatformPreset(id: "linkedin-square", name: "LinkedIn Square", icon: "briefcase", width: 1080, height: 1080, videoBitrateMbps: 8, maxSeconds: 600),
        PlatformPreset(id: "x", name: "X (Twitter)", icon: "xmark", width: 1920, height: 1080, videoBitrateMbps: 10, maxSeconds: 140),
        PlatformPreset(id: "snapchat", name: "Snapchat Spotlight", icon: "camera.viewfinder", width: 1080, height: 1920, videoBitrateMbps: 8, maxSeconds: 60, safeTop: 0.1, safeBottom: 0.2),
        PlatformPreset(id: "pinterest", name: "Pinterest 2:3", icon: "pin.fill", width: 1000, height: 1500, videoBitrateMbps: 8),
        PlatformPreset(id: "master", name: "Master (project size)", icon: "externaldrive.fill", width: 0, height: 0, videoBitrateMbps: 20),
    ]

    /// Resolves the "master" preset to the project's own canvas.
    func resolved(for project: Project) -> PlatformPreset {
        guard id == "master" else { return self }
        var p = self
        // Video encoders need even dimensions.
        p.width = Int(project.aspect.size.width) / 2 * 2; p.height = Int(project.aspect.size.height) / 2 * 2; p.fps = project.fps
        return p
    }
}
