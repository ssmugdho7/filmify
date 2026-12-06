import Foundation
import AVFoundation
import Testing
@testable import Chalchitra

/// The portable data in `shared/` (for the cross-platform app) is generated from the Swift definitions.
/// `CHALCHITRA_WRITE_SHARED=1 ./scripts/test.sh --filter SharedData` rewrites it; otherwise this test fails
/// when the files are out of date.
@Suite(.serialized) struct SharedDataTests {
    static let root = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent().appendingPathComponent("shared")
    static var writing: Bool { ProcessInfo.processInfo.environment["CHALCHITRA_WRITE_SHARED"] == "1" }

    static func rgba(_ c: RGBA?) -> Any { c.map { ["r": $0.r, "g": $0.g, "b": $0.b, "a": $0.a] } ?? NSNull() }
    static func encodable<T: Encodable>(_ v: T) throws -> Any {
        try JSONSerialization.jsonObject(with: JSONEncoder().encode(v), options: [.fragmentsAllowed])
    }

    static func files() throws -> [String: Any] {
        var out: [String: Any] = [:]
        out["templates/ad-templates.json"] = try AdTemplate.all.map { t -> [String: Any] in
            var bg: [String: Any]
            switch t.background {
            case .brandGradient: bg = ["type": "brandGradient"]
            case .dark: bg = ["type": "dark"]
            case .light: bg = ["type": "light"]
            case .warm: bg = ["type": "warm"]
            case .image: bg = ["type": "image"]
            case .festive(let a, let b): bg = ["type": "colors", "colors": [rgba(a), rgba(b)]]
            }
            return ["id": t.id, "titleKey": t.titleKey, "category": t.category.rawValue, "background": bg,
                    "headlineAnimation": t.headlineAnim.rawValue, "subAnimation": t.subAnim.rawValue,
                    "transition": t.transition.rawValue, "sceneSfx": t.sceneSFX?.rawValue ?? NSNull(), "musicMood": t.mood.rawValue,
                    "uppercase": t.caps, "captions": t.captions, "captionStyle": t.captionStyle.rawValue,
                    "accentBlob": t.accentBlob, "visualizer": t.showVisualizer,
                    "sample": ["en": try encodable(t.sampleEN), "bn": try encodable(t.sampleBN)]]
        }
        out["templates/text-presets.json"] = TextPreset.all.map { p -> [String: Any] in
            ["id": p.id, "text": ["en": p.en, "bn": p.bn], "size": p.size, "color": rgba(p.color), "stroke": rgba(p.stroke),
             "strokeWidth": p.strokeWidth, "box": rgba(p.box), "animation": p.animation.rawValue, "x": p.x, "y": p.y,
             "duration": p.duration, "brandRole": p.brandRole.map { "\($0)" as Any } ?? NSNull(), "bold": p.bold]
        }
        out["presets/platforms.json"] = PlatformPreset.all.map { p -> [String: Any] in
            ["id": p.id, "name": p.name, "width": p.width, "height": p.height, "fps": p.fps, "videoBitrateMbps": p.videoBitrateMbps,
             "maxSeconds": p.maxSeconds ?? NSNull(), "codec": p.codec == .hevc ? "hevc" : "h264", "safeTop": p.safeTop, "safeBottom": p.safeBottom]
        }
        out["presets/aspects.json"] = AspectPreset.allCases.map { ["id": $0.rawValue, "label": $0.label, "width": Int($0.size.width), "height": Int($0.size.height)] }
        out["styles/caption-styles.json"] = CaptionStyleID.allCases.map { id -> [String: Any] in
            let s = CaptionStyle.style(id)
            let mode: String = switch s.mode { case .wholeLine: "wholeLine"; case .highlightActive: "highlightActive"; case .revealWords: "revealWords"; case .oneWord: "oneWord" }
            return ["id": id.rawValue, "titleKey": s.titleKey, "font": s.fontName, "fontSize": s.fontSize, "textColor": rgba(s.textColor),
                    "activeColor": rgba(s.activeColor), "strokeColor": rgba(s.strokeColor), "strokeWidth": s.strokeWidth, "boxColor": rgba(s.boxColor),
                    "shadow": s.shadow, "uppercase": s.uppercase, "mode": mode, "verticalPosition": s.verticalPosition, "maxWordsPerLine": s.maxWordsPerLine]
        }
        out["styles/transitions.json"] = TransitionKind.allCases.filter { $0 != .none }.map { ["id": $0.rawValue, "defaultSeconds": 0.5, "titleKey": "transition.\($0.rawValue)"] }
        out["styles/text-animations.json"] = TextAnimation.allCases.map { ["id": $0.rawValue, "seconds": 0.6, "titleKey": "anim.\($0.rawValue)"] }
        out["styles/speed-ramps.json"] = SpeedRamp.presets.map { ["id": $0.key, "speeds": $0.values] }
        out["styles/color-filters.json"] = ColorFilter.presets.map { p -> [String: Any] in ["id": p.nameKey, "coreImageFilter": p.filter.map { $0 as Any } ?? NSNull()] }
        out["brand/brand-kit.default.json"] = try encodable(BrandKit())
        out["audio/sound-effects.json"] = SoundEffect.allCases.map { ["id": $0.rawValue, "file": "assets/sfx/\($0.rawValue).wav", "titleKey": "sfx.\($0.rawValue)"] }
        out["audio/music-beds.json"] = MusicMood.allCases.map { ["id": $0.rawValue, "bpm": $0.bpm, "file": "assets/music/\($0.rawValue).m4a", "seconds": 64] }
        out["fonts/fonts.json"] = FontLibrary.featured.prefix(18).map { ["postscriptName": $0] }
        var strings: [String: [String: String]] = [:]
        for (k, v) in L10n.strings.merging(L10n.extra, uniquingKeysWith: { a, _ in a }) { strings[k] = ["en": v.0, "bn": v.1] }
        out["i18n/strings.json"] = strings
        return out
    }

    @Test func sharedDataIsUpToDate() throws {
        for (path, obj) in try Self.files() {
            let url = Self.root.appendingPathComponent(path)
            let data = try JSONSerialization.data(withJSONObject: obj, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
            if Self.writing {
                try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
                try (data + Data("\n".utf8)).write(to: url)
            } else {
                let disk = try? Data(contentsOf: url)
                let a = disk.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? NSObject
                let b = try JSONSerialization.jsonObject(with: data) as? NSObject
                #expect(a != nil && a == b, "\(path) is out of date; run CHALCHITRA_WRITE_SHARED=1 ./scripts/test.sh --filter SharedData")
            }
        }
    }

    /// Renders the generated sound effects and music beds as plain audio files the other app can use directly.
    @Test func sharedAudioAssetsExist() throws {
        let sfxDir = Self.root.appendingPathComponent("assets/sfx"), musicDir = Self.root.appendingPathComponent("assets/music")
        if Self.writing {
            try FileManager.default.createDirectory(at: sfxDir, withIntermediateDirectories: true)
            try FileManager.default.createDirectory(at: musicDir, withIntermediateDirectories: true)
            for s in SoundEffect.allCases {
                let src = try AVAudioFile(forReading: s.url())
                let buf = AVAudioPCMBuffer(pcmFormat: src.processingFormat, frameCapacity: AVAudioFrameCount(src.length))!
                try src.read(into: buf)
                let dst = sfxDir.appendingPathComponent("\(s.rawValue).wav")
                try? FileManager.default.removeItem(at: dst)
                var settings = src.fileFormat.settings
                settings[AVFormatIDKey] = kAudioFormatLinearPCM; settings[AVLinearPCMBitDepthKey] = 16; settings[AVLinearPCMIsFloatKey] = false
                try AVAudioFile(forWriting: dst, settings: settings, commonFormat: .pcmFormatFloat32, interleaved: false).write(from: buf)
            }
            for m in MusicMood.allCases {
                let caf = try MusicBed.url(m, seconds: 64)
                let dst = musicDir.appendingPathComponent("\(m.rawValue).m4a")
                try? FileManager.default.removeItem(at: dst)
                let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/afconvert")
                p.arguments = ["-f", "m4af", "-d", "aac", "-b", "160000", caf.path, dst.path]
                try p.run(); p.waitUntilExit()
                #expect(p.terminationStatus == 0)
            }
        }
        for s in SoundEffect.allCases { #expect(FileManager.default.fileExists(atPath: sfxDir.appendingPathComponent("\(s.rawValue).wav").path)) }
        for m in MusicMood.allCases { #expect(FileManager.default.fileExists(atPath: musicDir.appendingPathComponent("\(m.rawValue).m4a").path)) }
    }
}
