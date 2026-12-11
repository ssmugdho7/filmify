import Foundation
import CoreGraphics

/// Canvas size presets. 16:9 and 9:16 are the main export targets.
enum AspectPreset: String, Codable, CaseIterable, Identifiable {
    case landscape16x9, portrait9x16, square1x1, portrait4x5, cinema21x9

    var id: String { rawValue }

    var size: CGSize {
        switch self {
        case .landscape16x9: return CGSize(width: 1920, height: 1080)
        case .portrait9x16:  return CGSize(width: 1080, height: 1920)
        case .square1x1:     return CGSize(width: 1080, height: 1080)
        case .portrait4x5:   return CGSize(width: 1080, height: 1350)
        case .cinema21x9:    return CGSize(width: 2560, height: 1080)
        }
    }

    var label: String {
        switch self {
        case .landscape16x9: return "16:9"
        case .portrait9x16:  return "9:16"
        case .square1x1:     return "1:1"
        case .portrait4x5:   return "4:5"
        case .cinema21x9:    return "21:9"
        }
    }
}

enum MediaKind: String, Codable { case video, image, audio }

struct MediaItem: Identifiable, Codable, Hashable {
    var id = UUID()
    var url: URL
    var kind: MediaKind
    var duration: Double   // seconds; images default to 5s
    var cursor: CursorTrack? = nil   // present for screen recordings
    var hiddenFromBin: Bool? = nil
    var name: String { url.lastPathComponent }
}

/// Animatable properties of a visual layer.
struct Transform: Codable, Hashable {
    var x: Double = 0.5        // normalized canvas coords, 0...1 from left
    var y: Double = 0.5        // normalized canvas coords, 0...1 from top
    var scale: Double = 1
    var rotation: Double = 0   // radians
    var opacity: Double = 1
    var stretchX: Double? = nil
    var stretchY: Double? = nil
}

enum Easing: String, Codable, CaseIterable { case linear, easeIn, easeOut, easeInOut }

struct Keyframe: Identifiable, Codable, Hashable {
    var id = UUID()
    var time: Double          // seconds relative to clip start
    var transform: Transform
    var easing: Easing = .easeInOut
}

/// Entry transitions: the clip animates in over whatever is below it. 32 kinds plus none.
enum TransitionKind: String, Codable, CaseIterable {
    case none, crossfade, zoomBlur, whipPan, slideLeft, slideUp, glitch, lightLeak
    case slideRight, slideDown, wipeLeft, wipeRight, wipeUp, wipeDown, iris, doors, blinds
    case zoomIn, zoomOut, spin, swirl, blurIn, pixelate, flash, dipBlack, cube, flip
    case filmBurn, lightLeakPink, lightLeakBlue, rgbSplit, bounceIn, rollIn
}

/// One item on the timeline. A clip either references media or carries generated content.
struct Clip: Identifiable, Codable, Hashable {
    enum Content: Codable, Hashable {
        case media(UUID)
        case text(TextLayer)
        case shape(ShapeLayer)
        case solid(RGBA)
        case carousel(CarouselLayer)
        case visualizer(VisualizerLayer)
        case logo(LogoLayer)
        case gradient(GradientLayer)
    }

    var id = UUID()
    var content: Content
    var start: Double                 // timeline position (s)
    var duration: Double              // length on timeline (s)
    var sourceIn: Double = 0          // trim start inside the source (s)
    var speed: Double = 1
    var volume: Float = 1
    var volumeBeforeMute: Float? = nil
    var fadeIn: Double = 0
    var fadeOut: Double = 0
    var keyframes: [Keyframe] = []
    var baseTransform = Transform()
    var chromaKey: ChromaKey?
    var cursorFX: CursorFX?
    var color = ColorAdjust()
    var transitionIn: TransitionKind = .none
    /// Length of the entry transition in seconds (nil = 0.5).
    var transitionDuration: Double? = nil
    /// Speed curve: speeds at evenly spaced points across the source, linear in between. Overrides `speed`.
    var speedRamp: [Double]? = nil
    /// Stacking order among visual clips; higher draws on top (nil = 0, then track order, then timeline order).
    var z: Int? = nil
    var groupId: UUID? = nil

    var end: Double { start + duration }
    var transitionLength: Double { transitionDuration ?? 0.5 }
}

struct Track: Identifiable, Codable, Hashable {
    enum Kind: String, Codable { case visual, audio, caption }
    var id = UUID()
    var kind: Kind
    var name: String
    var clips: [Clip] = []
    var isMuted = false
    var isHidden = false
}

struct Project: Codable {
    var name = "Untitled"
    var aspect: AspectPreset = .landscape16x9
    /// Custom canvas pixel size; overrides `aspect` when set.
    var customSize: CGSizeCodable? = nil
    var fps: Int = 30
    var background = RGBA.black
    var media: [MediaItem] = []
    /// Index 0 is the bottom-most layer.
    var tracks: [Track] = [
        Track(kind: .visual, name: "Video 1"),
        Track(kind: .visual, name: "Overlay"),
        Track(kind: .audio, name: "Music"),
        Track(kind: .caption, name: "Captions"),
    ]
    var captions: [CaptionCue] = []
    /// Music volume while someone speaks (clips on a "Voice" track), e.g. 0.25. nil = no ducking.
    var duckLevel: Double? = nil
    var captionStyle: CaptionStyleID = .boldPop

    /// Canvas size in pixels (always even, which video encoders need).
    var canvasSize: CGSize {
        guard let c = customSize else { return aspect.size }
        return CGSize(width: max(Int(c.width) / 2 * 2, 16), height: max(Int(c.height) / 2 * 2, 16))
    }

    var duration: Double {
        let ends = tracks.flatMap(\.clips).map(\.end) + captions.map(\.end)
        return max(ends.max() ?? 0, 1)
    }
}

struct RGBA: Codable, Hashable {
    var r: Double, g: Double, b: Double, a: Double = 1
    static let black = RGBA(r: 0, g: 0, b: 0)
    static let white = RGBA(r: 1, g: 1, b: 1)
    static let green = RGBA(r: 0, g: 1, b: 0)
    var cgColor: CGColor { CGColor(red: r, green: g, blue: b, alpha: a) }
}

struct ChromaKey: Codable, Hashable {
    var keyColor = RGBA.green
    var tolerance: Double = 0.25
    var softness: Double = 0.1
}

struct ColorAdjust: Codable, Hashable {
    var brightness: Double = 0     // -1...1
    var contrast: Double = 1       // 0...2
    var saturation: Double = 1     // 0...2
    var filter: String? = nil      // CIFilter name for presets, e.g. CIPhotoEffectChrome
    var isIdentity: Bool { brightness == 0 && contrast == 1 && saturation == 1 && filter == nil }
}

/// A two- or three-colour background that slowly drifts.
struct GradientLayer: Codable, Hashable {
    var colors: [RGBA]
    /// Degrees; 90 = bottom to top.
    var angle: Double = 120
    /// Degrees per second of slow rotation (0 = still).
    var drift: Double = 6
}

struct CarouselLayer: Codable, Hashable {
    enum Layout: String, Codable, CaseIterable { case ring, coverFlow }
    var imageIDs: [UUID]
    var layout: Layout = .ring
    var secondsPerTurn: Double = 6
}

struct VisualizerLayer: Codable, Hashable {
    enum Style: String, Codable, CaseIterable { case bars, wave, circle }
    var audioID: UUID
    var style: Style = .bars
    var color = RGBA.white
}
