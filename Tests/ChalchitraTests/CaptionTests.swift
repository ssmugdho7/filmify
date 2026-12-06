import AVFoundation
import CoreImage
import Foundation
import Testing
@testable import Chalchitra

@Suite(.serialized) struct CaptionTests {
    static let sentence = "Welcome to Chalchitra Studio. Today we will make a short video with automatic captions."

    static func words(_ text: String, start: Double = 0.5, duration: Double = 4) -> [CaptionWord] {
        ScriptToVideoEngine.estimateWordTimings(text, start: start, duration: duration)
    }

    @Test func chunkerRespectsWordLimitAndGaps() {
        var w = Self.words(Self.sentence)
        w.append(CaptionWord(text: "Later", start: 9, end: 9.5))     // after a long pause
        let cues = CaptionChunker.cues(from: w, maxWords: 4)
        #expect(cues.allSatisfy { $0.words.count <= 4 })
        #expect(cues.last?.text == "Later")
        #expect(zip(cues, cues.dropFirst()).allSatisfy { $0.end <= $1.start })
        #expect(cues.flatMap(\.words).count == w.count)
    }

    @Test func srtIsWellFormed() {
        let cues = CaptionChunker.cues(from: Self.words("এটি একটি পরীক্ষা। This is a test.", start: 61.25), maxWords: 3)
        let srt = SRT.export(cues)
        let blocks = srt.components(separatedBy: "\n\n").filter { !$0.isEmpty }
        #expect(blocks.count == cues.count)
        #expect(blocks[0].hasPrefix("1\n00:01:01,250 --> "))
        #expect(srt.contains("এটি"))
    }

    /// Burns captions into frames for every style, in English and Bangla, and checks text is drawn
    /// in the lower part of the frame (or the middle for Bounce).
    @Test(arguments: CaptionStyleID.allCases)
    func everyStyleDrawsCaptions(style: CaptionStyleID) throws {
        for (lang, text) in [("en", "Make videos faster with captions"), ("bn", "সহজে ভিডিও বানান আজই")] {
            var p = Project(); p.aspect = .portrait9x16; p.captionStyle = style
            p.tracks[0].clips = [Clip(content: .solid(RGBA(r: 0.2, g: 0.25, b: 0.3)), start: 0, duration: 5)]
            p.captions = CaptionChunker.cues(from: Self.words(text), maxWords: CaptionStyle.style(style).maxWordsPerLine)
            let r = FrameRenderer(project: p)
            let cg = try Fixtures.snapshot(r.render(time: 1.6, sources: [:]), size: p.aspect.size, name: "caption-\(style.rawValue)-\(lang)")
            let bg = Fixtures.pixel(cg, x: 20, y: 20)
            let y = CaptionStyle.style(style).verticalPosition * 1920
            let band = CGRect(x: 60, y: y - 150, width: 960, height: 300)
            #expect(Fixtures.fractionDifferent(cg, in: band, from: (bg.r, bg.g, bg.b)) > 0.02, "\(style) \(lang): no caption drawn")
            // Nothing drawn after the last cue ends.
            let after = try Fixtures.snapshot(r.render(time: 4.9, sources: [:]), size: p.aspect.size, name: "caption-\(style.rawValue)-\(lang)-after")
            #expect(Fixtures.fractionDifferent(after, in: band, from: (bg.r, bg.g, bg.b)) < 0.005)
        }
    }

    /// Regression: thick outlines used to be drawn on top of the fill and hide the letters.
    @Test func outlineDoesNotCoverTheFill() throws {
        // The "Outline" caption style: 72 pt with a 10 pt outline.
        let img = TextRasterizer.image("Make videos", font: "Helvetica-Bold", size: 72, color: .white,
                                       stroke: .black, strokeWidth: 10, box: nil)
        let cg = try Fixtures.snapshot(img, size: img.extent.size, name: "outline-regression")
        let rect = CGRect(x: 0, y: 0, width: cg.width, height: cg.height)
        let notWhite = Fixtures.fractionDifferent(cg, in: rect, from: (255, 255, 255), tolerance: 60)
        #expect(notWhite < 0.85, "almost no white fill left: \(notWhite)")
    }

    @Test func burnedInCaptionsExport() async throws {
        var p = Project(); p.aspect = .portrait9x16; p.captionStyle = .karaoke
        p.tracks[0].clips = [Clip(content: .solid(RGBA(r: 0.1, g: 0.1, b: 0.15)), start: 0, duration: 3)]
        p.captions = CaptionChunker.cues(from: Self.words("Captions burned into the video বাংলা সহ", duration: 2.5), maxWords: 6)
        let out = try Fixtures.folder("exports").appendingPathComponent("captions.mp4")
        try await Exporter.exportVideo(p, preset: PlatformPreset.all.first { $0.id == "tiktok" }!, reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let frame = try await Fixtures.frame(of: out, at: 1.5)
        try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: frame.width, height: frame.height), name: "caption-export")
        let bg = Fixtures.pixel(frame, x: 20, y: 20)
        #expect(Fixtures.fractionDifferent(frame, in: CGRect(x: 60, y: 1300, width: 960, height: 400), from: (bg.r, bg.g, bg.b)) > 0.02)
    }

    /// Speaks a sentence with a built-in macOS voice and transcribes it on-device with Whisper.
    /// Downloads the model (~630 MB) on first run, so it only runs with CHALCHITRA_WHISPER=1.
    @Test(.enabled(if: ProcessInfo.processInfo.environment["CHALCHITRA_WHISPER"] == "1"), .timeLimit(.minutes(30)))
    func whisperTranscribesSpeech() async throws {
        let voice = try #require(Fixtures.voice(language: "en"))
        let audio = try await SystemVoiceProvider().synthesize(Self.sentence, voice: voice, rate: 1)
        let duration = try await AVURLAsset(url: audio).load(.duration).seconds
        #expect(duration > 2)

        let words = try await WhisperTranscriber().transcribeWords(audioURL: audio, language: .english) { _ in }
        let heard = words.map { $0.text.lowercased().trimmingCharacters(in: .punctuationCharacters) }
        print("Whisper heard:", heard.joined(separator: " "))
        for expected in ["welcome", "today", "short", "video", "captions"] {
            #expect(heard.contains(expected), "missing \"\(expected)\"")
        }
        #expect(zip(words, words.dropFirst()).allSatisfy { $0.start <= $1.start })
        #expect(words.allSatisfy { $0.end >= $0.start && $0.start >= 0 && $0.end <= duration + 0.5 })

        let cues = CaptionChunker.cues(from: words, maxWords: 4)
        let srt = SRT.export(cues)
        print(srt)
        #expect(cues.count >= 3)
        #expect(srt.lowercased().contains("welcome"))
    }

    /// Same for Bangla, with the macOS Bangla voice (Piya) if it is installed.
    @Test(.enabled(if: ProcessInfo.processInfo.environment["CHALCHITRA_WHISPER"] == "1"), .timeLimit(.minutes(30)))
    func whisperTranscribesBangla() async throws {
        guard let voice = Fixtures.voice(language: "bn") else { print("No Bangla voice installed; skipped."); return }
        let text = "আমরা আজ একটি ভিডিও বানাব। বাংলা ক্যাপশন স্বয়ংক্রিয়ভাবে তৈরি হবে।"
        let audio = try await SystemVoiceProvider().synthesize(text, voice: voice, rate: 1)
        let words = try await WhisperTranscriber().transcribeWords(audioURL: audio, language: .bangla) { _ in }
        let heard = words.map(\.text).joined(separator: " ")
        print("Whisper heard (bn):", heard)
        #expect(words.count >= 5)
        #expect(heard.unicodeScalars.contains { (0x0980...0x09FF).contains($0.value) }, "no Bangla script in the transcript")
        // The only built-in Bangla voice (Piya, compact quality) is hard to understand, so this checks that
        // Whisper produces timed Bangla words, not exact spelling. Real speech transcribes far better.
        #expect(["বানাব", "ভিডিও", "বাংলা", "হবে", "হোবে"].contains { heard.contains($0) })
        #expect(zip(words, words.dropFirst()).allSatisfy { $0.start <= $1.start })
    }
}
