import Foundation

enum TextAnimation: String, Codable, CaseIterable, Identifiable {
    case none, fadeUp, typewriter, popIn, slideIn, bounce, glow, wordByWord
    case slam, blurIn, slideUp, spinIn, wipe, flicker
    var id: String { rawValue }
}

struct TextLayer: Codable, Hashable {
    var text: String
    var fontName = "Hind Siliguri"     // good Bangla + Latin coverage; falls back to system
    var fontSize: Double = 96
    var color = RGBA.white
    var stroke: RGBA? = nil
    var strokeWidth: Double = 0
    var background: RGBA? = nil
    var animation: TextAnimation = .fadeUp
    /// Wrap width as a fraction of the canvas width (nil = 0.9).
    var wrap: Double? = nil
}

enum ShapeKind: String, Codable, CaseIterable { case rectangle, roundedRect, circle, arrow, line, star }

struct ShapeLayer: Codable, Hashable {
    var kind: ShapeKind
    var size = CGSizeCodable(width: 400, height: 200)
    var fill: RGBA? = RGBA(r: 1, g: 0.8, b: 0)
    var stroke: RGBA? = nil
    var strokeWidth: Double = 0
}

struct CGSizeCodable: Codable, Hashable { var width: Double; var height: Double }

struct CaptionWord: Codable, Hashable {
    var text: String
    var start: Double
    var end: Double
}

struct CaptionCue: Identifiable, Codable, Hashable {
    var id = UUID()
    var words: [CaptionWord]
    var start: Double { words.first?.start ?? 0 }
    var end: Double { words.last?.end ?? 0 }
    var text: String { words.map(\.text).joined(separator: " ") }
}
