import Foundation
import AVFoundation

/// Script → scenes → voice-over → timed captions → timeline.
/// Each paragraph (or sentence, for short scripts) becomes a scene. Scene visuals cycle through the
/// images/videos the user picked; with none, a colored background with the scene title is used.
struct ScriptToVideoRequest {
    var script: String
    var voice: VoiceOption
    var provider: VoiceProvider
    var aspect: AspectPreset
    var visuals: [MediaItem]
    var captionStyle: CaptionStyleID
    var rate: Double = 1
}

enum ScriptToVideoEngine {
    static func scenes(from script: String) -> [String] {
        let paras = script.components(separatedBy: "\n\n").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        if paras.count > 1 { return paras }
        // Split on sentence enders for English (.!?) and Bangla (।)
        var out: [String] = [], cur = ""
        for ch in script {
            cur.append(ch)
            if ".!?।".contains(ch) { out.append(cur.trimmingCharacters(in: .whitespaces)); cur = "" }
        }
        if !cur.trimmingCharacters(in: .whitespaces).isEmpty { out.append(cur.trimmingCharacters(in: .whitespaces)) }
        return out.filter { !$0.isEmpty }
    }

    static func build(_ req: ScriptToVideoRequest, progress: @escaping (Double) -> Void) async throws -> Project {
        var project = Project()
        project.aspect = req.aspect
        project.captionStyle = req.captionStyle
        project.media = req.visuals
        let palette: [RGBA] = [RGBA(r: 0.1, g: 0.12, b: 0.3), RGBA(r: 0.35, g: 0.1, b: 0.4), RGBA(r: 0.05, g: 0.3, b: 0.3)]

        let scenes = scenes(from: req.script)
        var t = 0.0
        var words: [CaptionWord] = []
        for (i, scene) in scenes.enumerated() {
            let audioURL = try await req.provider.synthesize(scene, voice: req.voice, rate: req.rate)
            let dur = try await AVURLAsset(url: audioURL).load(.duration).seconds
            let length = max(dur + 0.3, 1.5)
            let voiceItem = MediaItem(url: audioURL, kind: .audio, duration: dur)
            project.media.append(voiceItem)
            project.tracks[2].clips.append(Clip(content: .media(voiceItem.id), start: t, duration: dur))

            var visual: Clip
            if !req.visuals.isEmpty {
                let item = req.visuals[i % req.visuals.count]
                visual = Clip(content: .media(item.id), start: t, duration: length)
                if item.kind == .image {   // gentle Ken Burns zoom
                    visual.keyframes = [Keyframe(time: 0, transform: Transform(scale: 1.0)),
                                        Keyframe(time: length, transform: Transform(scale: 1.12), easing: .linear)]
                }
            } else {
                visual = Clip(content: .solid(palette[i % palette.count]), start: t, duration: length)
            }
            visual.transitionIn = i == 0 ? .crossfade : .zoomBlur
            project.tracks[0].clips.append(visual)

            words += estimateWordTimings(scene, start: t, duration: dur)
            t += length
            progress(Double(i + 1) / Double(scenes.count))
        }
        project.captions = CaptionChunker.cues(from: words, maxWords: CaptionStyle.style(req.captionStyle).maxWordsPerLine)
        return project
    }

    /// Since we know the exact text, distribute words over the audio by character length.
    /// (Run Auto Caption afterwards for precise Whisper alignment.)
    static func estimateWordTimings(_ text: String, start: Double, duration: Double) -> [CaptionWord] {
        let tokens = text.split(whereSeparator: \.isWhitespace).map(String.init)
        let total = Double(tokens.reduce(0) { $0 + $1.count + 1 })
        var t = start
        return tokens.map { w in
            let d = duration * Double(w.count + 1) / max(total, 1)
            defer { t += d }
            return CaptionWord(text: w, start: t, end: t + d)
        }
    }
}
