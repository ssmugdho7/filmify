import AVFoundation
import CoreImage
import Foundation
import Testing
@testable import Chalchitra

/// Templates, storyboards and the end-to-end "Make an ad" pipeline.
@Suite(.serialized) struct AdTests {
    static func images() throws -> [URL] {
        try [Fixtures.image("product-a", size: CGSize(width: 800, height: 800), color: RGBA(r: 0.9, g: 0.9, b: 0.92), square: RGBA(r: 0.8, g: 0.2, b: 0.3), label: "A"),
             Fixtures.image("product-b", size: CGSize(width: 1200, height: 800), color: RGBA(r: 0.2, g: 0.5, b: 0.8), square: .white, label: "B"),
             Fixtures.image("product-c", size: CGSize(width: 800, height: 1000), color: RGBA(r: 0.3, g: 0.6, b: 0.3), label: "C")]
    }

    static func frameDiffers(_ cg: CGImage, _ name: String) -> Bool {
        // A scene should have more than a flat background: count pixels far from the corner colour.
        let c = Fixtures.pixel(cg, x: 4, y: 4)
        return Fixtures.fractionDifferent(cg, in: CGRect(x: 0, y: 0, width: cg.width, height: cg.height), from: (c.r, c.g, c.b), tolerance: 60) > 0.004
    }

    @Test(arguments: AdTemplate.all.map(\.id))
    func templateRendersInPortraitAndLandscape(id: String) async throws {
        let tpl = AdTemplate.find(id)
        for aspect in [AspectPreset.portrait9x16, .landscape16x9] {
            for bangla in [false, true] {
                var req = AdRequest(storyboard: tpl.sample(bangla: bangla), template: tpl)
                req.aspect = aspect; req.images = try Self.images(); req.useMusic = false
                let p = try await TemplateEngine.build(req)
                #expect(p.duration > 0.9)
                let r = FrameRenderer(project: p)
                // Middle of every scene, after the entry animations.
                var t = 0.0
                for (i, s) in req.storyboard.scenes.enumerated() {
                    let len = p.tracks[0].clips[i].duration
                    let at = t + min(len * 0.7, len - 0.2)
                    let name = "tpl-\(id)-\(aspect.label.replacingOccurrences(of: ":", with: "x"))-\(bangla ? "bn" : "en")-\(i)"
                    let cg = try Fixtures.snapshot(r.render(time: at, sources: [:]), size: p.canvasSize, name: name)
                    #expect(Self.frameDiffers(cg, name), "\(name) (\(s.kind)) looks empty")
                    t += len
                }
            }
        }
    }

    @Test func ruleBasedStoryboardFromScript() {
        var b = AdBrief(product: "Aroma Mug", script: "Tired of cold tea? Meet the Aroma Mug. It keeps tea hot for six hours. Now only ৳890. Order now on our page!")
        b.imageCount = 2
        let sb = StoryboardWriter.ruleBased(b)
        #expect(sb.scenes.first?.kind == .hook)
        #expect(sb.scenes.contains { $0.kind == .price && $0.price == "৳890" })
        #expect(sb.scenes.last?.kind == .cta)
        #expect(sb.scenes.allSatisfy { ($0.imageIndex ?? 0) < 2 })
        #expect(sb.scenes.compactMap(\.voice).joined(separator: " ").contains("six hours"))
    }

    @Test func ruleBasedStoryboardFromContextBangla() {
        let b = AdBrief(product: "মিষ্টি ঘর", context: "খাঁটি দুধের মিষ্টি, প্রতিদিন তাজা, ঢাকায় হোম ডেলিভারি", price: "৳ ৪৫০", oldPrice: "৳ ৫৫০",
                        language: .bn, seconds: 25, imageCount: 1)
        let sb = StoryboardWriter.ruleBased(b)
        #expect(sb.language == "bn")
        #expect(sb.scenes.first?.kind == .hook && sb.scenes.last?.kind == .cta)
        #expect(sb.scenes.contains { $0.kind == .price && $0.oldPrice == "৳ ৫৫০" })
        #expect(sb.scenes.contains { $0.headline.contains("তাজা") })
    }

    @Test func aiStoryboardIsParsedAndValidated() throws {
        let reply = """
        Here you go:
        ```json
        {"title":"Mug","language":"en","musicMood":"upbeat","scenes":[
          {"kind":"hook","headline":"Cold tea again? Not anymore with our brand new amazing mug today","voice":"Cold tea again?","imageIndex":7},
          {"kind":"cta","headline":"Order now","voice":"Order now!","seconds":99}]}
        ```
        """
        let sb = try StoryboardWriter.validate(StoryboardWriter.parse(reply), imageCount: 3)
        #expect(sb.scenes.count == 2)
        #expect(sb.scenes[0].imageIndex == 1, "index wraps to the images the user has")
        #expect(sb.scenes[0].headline.split(separator: " ").count <= 10)
        #expect(sb.scenes[1].seconds == 15)
        #expect(throws: StoryboardError.self) { try StoryboardWriter.parse("sorry, no") }
        #expect(throws: StoryboardError.self) { try StoryboardWriter.validate(AdStoryboard(title: "", scenes: []), imageCount: 0) }
    }

    @Test func duckingLowersMusicOnlyWhileSpeaking() {
        let music = Clip(content: .solid(.black), start: 0, duration: 10, volume: 1, fadeIn: 1)
        let speech = [2.0...4.0, 4.5...5.0, 8.0...9.0]   // the first two merge (gap under 1 s)
        let pts = AudioEnvelope.points(for: music, voice: speech, duckLevel: 0.2)
        func gain(_ t: Double) -> Float { AudioEnvelope.gain(music, at: t, speech: AudioEnvelope.merged(speech), duckLevel: 0.2) }
        #expect(gain(0.5) < 0.6, "fade in")
        #expect(gain(1.5) == 1)
        #expect(abs(gain(3) - 0.2) < 1e-6 && abs(gain(4.2) - 0.2) < 1e-6, "short gaps stay ducked")
        #expect(gain(7) == 1)
        #expect(abs(gain(8.5) - 0.2) < 1e-6)
        #expect(pts.first?.time == 0 && pts.last?.time == 10)
        #expect(zip(pts, pts.dropFirst()).allSatisfy { $0.time < $1.time })
    }

    @Test(arguments: MusicMood.allCases)
    func musicBedsAreAudible(mood: MusicMood) throws {
        let url = try MusicBed.url(mood, seconds: 8)
        let f = try AVAudioFile(forReading: url)
        #expect(abs(Double(f.length) / f.fileFormat.sampleRate - 8) < 0.1)
        let buf = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: AVAudioFrameCount(f.length))!
        try f.read(into: buf)
        let ch = buf.floatChannelData![0]
        var sum: Float = 0, peak: Float = 0
        for i in Int(f.length / 4)..<Int(f.length * 3 / 4) { sum += ch[i] * ch[i]; peak = max(peak, abs(ch[i])) }
        let rms = (sum / Float(f.length / 2)).squareRoot()
        #expect(rms > 0.03 && peak <= 0.81, "\(mood): rms \(rms), peak \(peak)")
    }

    @Test(arguments: SoundEffect.allCases)
    func soundEffectsRender(sfx: SoundEffect) throws {
        let f = try AVAudioFile(forReading: sfx.url())
        #expect(f.length > 1000)
    }

    /// The whole pipeline with the free Mac voice: storyboard → voice → template → music ducking → export.
    @Test func makeAnAdEndToEnd() async throws {
        guard let voice = Fixtures.voice(language: "en") else { return }
        let brief = AdBrief(product: "Aroma Mug", script: "Meet the Aroma Mug. Tea stays hot for six hours. Now only 890 taka. Order now!",
                            imageCount: 2, templateID: "product-ad")
        var req = AdRequest(storyboard: StoryboardWriter.ruleBased(brief), template: AdTemplate.find(brief.templateID))
        req.images = Array(try Self.images().prefix(2)); req.voice = (SystemVoiceProvider(), voice)
        var brand = BrandKit(); brand.handle = "@aromamug"; req.brand = brand
        for aspect in [AspectPreset.portrait9x16, .landscape16x9] {
            req.aspect = aspect
            let p = try await TemplateEngine.build(req)
            let voiceClips = p.tracks.first { $0.name == "Voice" }!.clips
            #expect(voiceClips.count == 4)
            #expect(p.duckLevel != nil && !p.tracks[2].clips.isEmpty)
            // Each scene is at least as long as its voice line.
            for (i, v) in voiceClips.enumerated() { #expect(p.tracks[0].clips[i].end >= v.end - 0.01) }
            let preset = PlatformPreset.all.first { $0.id == (aspect == .portrait9x16 ? "ig-reels" : "youtube-1080") }!
            let out = try Fixtures.folder("exports").appendingPathComponent("ad-\(aspect.rawValue).mp4")
            try await Exporter.exportVideo(p, preset: preset, reframe: .fit, to: out, audioLevels: [:]) { _ in }
            let asset = AVURLAsset(url: out)
            #expect(abs(try await asset.load(.duration).seconds - p.duration) < 0.2)
            #expect(try await asset.loadTracks(withMediaType: .audio).count == 1)
            let size = try await asset.loadTracks(withMediaType: .video).first!.load(.naturalSize)
            #expect(size == preset.size)
            let mid = try await Fixtures.frame(of: out, at: p.tracks[0].clips[1].start + 1.2)
            try Fixtures.snapshot(CIImage(cgImage: mid), size: CGSize(width: mid.width, height: mid.height), name: "ad-e2e-\(aspect.rawValue)")
            #expect(Self.frameDiffers(mid, "ad-e2e"))
        }
    }
}
