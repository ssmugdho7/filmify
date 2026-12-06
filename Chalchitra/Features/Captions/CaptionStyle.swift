import Foundation

/// The ten built-in caption looks. All of them support Bangla and English text.
enum CaptionStyleID: String, Codable, CaseIterable, Identifiable {
    case clean, boldPop, karaoke, boxed, neon, outline, typewriter, bounce, gradientBar, minimalLower
    var id: String { rawValue }
}

struct CaptionStyle {
    enum WordMode { case wholeLine, highlightActive, revealWords, oneWord }

    var id: CaptionStyleID
    var titleKey: String
    var fontName: String
    var fontSize: Double          // at 1080p short side
    var textColor: RGBA
    var activeColor: RGBA         // highlighted word color
    var strokeColor: RGBA?
    var strokeWidth: Double
    var boxColor: RGBA?
    var shadow: Bool
    var uppercase: Bool
    var mode: WordMode
    var verticalPosition: Double  // 0 top ... 1 bottom
    var maxWordsPerLine: Int

    static func style(_ id: CaptionStyleID) -> CaptionStyle { all[id]! }

    static let all: [CaptionStyleID: CaptionStyle] = {
        let yellow = RGBA(r: 1, g: 0.86, b: 0.1)
        let cyan = RGBA(r: 0.2, g: 0.95, b: 1)
        let pink = RGBA(r: 1, g: 0.25, b: 0.6)
        let half = RGBA(r: 0, g: 0, b: 0, a: 0.6)
        func s(_ id: CaptionStyleID, font: String = "Hind Siliguri Bold", size: Double = 64,
               text: RGBA = .white, active: RGBA = yellow, stroke: RGBA? = .black, sw: Double = 6,
               box: RGBA? = nil, shadow: Bool = true, upper: Bool = false,
               mode: WordMode = .highlightActive, y: Double = 0.78, words: Int = 4) -> CaptionStyle {
            CaptionStyle(id: id, titleKey: "caption.style.\(id.rawValue)", fontName: font, fontSize: size,
                         textColor: text, activeColor: active, strokeColor: stroke, strokeWidth: sw,
                         boxColor: box, shadow: shadow, uppercase: upper, mode: mode,
                         verticalPosition: y, maxWordsPerLine: words)
        }
        let list: [CaptionStyle] = [
            s(.clean, size: 52, stroke: nil, sw: 0, mode: .wholeLine, words: 7),
            s(.boldPop, size: 78, upper: true),
            s(.karaoke, active: cyan, mode: .highlightActive, words: 6),
            s(.boxed, size: 56, stroke: nil, sw: 0, box: half, shadow: false, mode: .wholeLine, words: 6),
            s(.neon, active: pink, stroke: pink, sw: 3),
            s(.outline, size: 72, text: .white, active: .white, stroke: .black, sw: 10, shadow: false, mode: .wholeLine),
            s(.typewriter, font: "Menlo-Bold", size: 54, stroke: nil, sw: 0, box: half, mode: .revealWords, words: 6),
            s(.bounce, size: 90, upper: true, mode: .oneWord, y: 0.6, words: 1),
            s(.gradientBar, size: 56, active: yellow, stroke: nil, sw: 0, box: RGBA(r: 0.35, g: 0.1, b: 0.8, a: 0.85), mode: .highlightActive, words: 5),
            s(.minimalLower, size: 44, stroke: nil, sw: 0, shadow: true, mode: .wholeLine, y: 0.9, words: 9),
        ]
        return Dictionary(uniqueKeysWithValues: list.map { ($0.id, $0) })
    }()
}

enum CaptionChunker {
    /// Groups word-level timings into on-screen cues for a style.
    static func cues(from words: [CaptionWord], maxWords: Int, maxGap: Double = 0.6) -> [CaptionCue] {
        var cues: [CaptionCue] = []
        var current: [CaptionWord] = []
        for w in words {
            if let last = current.last, current.count >= maxWords || w.start - last.end > maxGap {
                cues.append(CaptionCue(words: current)); current = []
            }
            current.append(w)
        }
        if !current.isEmpty { cues.append(CaptionCue(words: current)) }
        return cues
    }
}

enum SRT {
    static func export(_ cues: [CaptionCue]) -> String {
        func ts(_ t: Double) -> String {
            let ms = Int((t * 1000).rounded())
            return String(format: "%02d:%02d:%02d,%03d", ms / 3_600_000, (ms / 60_000) % 60, (ms / 1000) % 60, ms % 1000)
        }
        return cues.enumerated().map { i, c in "\(i + 1)\n\(ts(c.start)) --> \(ts(c.end))\n\(c.text)\n" }
            .joined(separator: "\n")
    }
}
