import AVFoundation
import CoreImage
import Foundation
import Testing
@testable import Chalchitra

@Suite(.serialized) struct MediaTests {
    static func preset(_ id: String) -> PlatformPreset { PlatformPreset.all.first { $0.id == id }! }

    // MARK: Script to Video with the free macOS voices

    @Test func scriptToVideoEnglish() async throws {
        let voice = try #require(Fixtures.voice(language: "en"))
        let script = """
        Did you know you can make a video in one minute?

        Write your script, pick a voice, and Chalchitra builds the scenes.

        Then export it for Reels, Shorts or YouTube.
        """
        let req = ScriptToVideoRequest(script: script, voice: voice, provider: SystemVoiceProvider(),
                                       aspect: .portrait9x16, visuals: [], captionStyle: .boldPop)
        var steps: [Double] = []
        let project = try await ScriptToVideoEngine.build(req) { steps.append($0) }

        #expect(project.tracks[0].clips.count == 3)
        #expect(project.tracks[2].clips.count == 3)
        #expect(steps.last == 1)
        // Scenes follow each other without overlap; each voice clip fits inside its scene.
        let scenes = project.tracks[0].clips, voices = project.tracks[2].clips
        for (s, v) in zip(scenes, voices) { #expect(v.start == s.start && v.end <= s.end) }
        for (a, b) in zip(scenes, scenes.dropFirst()) { #expect(abs(a.end - b.start) < 0.001) }
        // Captions: every word of the script, in order, inside the video.
        let words = project.captions.flatMap(\.words)
        #expect(words.count == script.split(whereSeparator: \.isWhitespace).count)
        #expect(zip(words, words.dropFirst()).allSatisfy { $0.end <= $1.start + 0.0001 })
        #expect((words.last?.end ?? 99) <= project.duration)

        let out = try Fixtures.folder("exports").appendingPathComponent("script-to-video.mp4")
        try await Exporter.exportVideo(project, preset: Self.preset("fb-reels"), reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let asset = AVURLAsset(url: out)
        #expect(abs(try await asset.load(.duration).seconds - project.duration) < 0.2)
        let audio = try await asset.loadTracks(withMediaType: .audio)
        #expect(!audio.isEmpty, "exported video has no voice-over")
        let size = try await asset.loadTracks(withMediaType: .video).first!.load(.naturalSize)
        #expect(size == CGSize(width: 1080, height: 1920))
        let frame = try await Fixtures.frame(of: out, at: voices[1].start + 1)
        try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: 1080, height: 1920), name: "script-to-video")
    }

    @Test func scriptToVideoBangla() async throws {
        guard let voice = Fixtures.voice(language: "bn") else {
            print("No Bangla macOS voice installed; Bangla Script to Video needs one (or a cloud voice).")
            // Without a voice the engine must fail with a clear message rather than hang.
            let fake = VoiceOption(id: "com.apple.voice.missing.bn-BD", name: "Bangla (missing)", languageCode: "bn-BD")
            let req = ScriptToVideoRequest(script: "আমার সোনার বাংলা।", voice: fake, provider: SystemVoiceProvider(),
                                           aspect: .portrait9x16, visuals: [], captionStyle: .clean)
            do { _ = try await ScriptToVideoEngine.build(req) { _ in } } catch {
                print("Missing voice error:", error.localizedDescription)
            }
            return
        }
        let req = ScriptToVideoRequest(script: "আজ আমরা একটি ছোট ভিডিও বানাব। ক্যাপশন নিজে থেকেই আসবে।", voice: voice,
                                       provider: SystemVoiceProvider(), aspect: .portrait9x16, visuals: [], captionStyle: .karaoke)
        let project = try await ScriptToVideoEngine.build(req) { _ in }
        #expect(project.tracks[2].clips.count == 2)
        #expect(project.captions.flatMap(\.words).contains { $0.text.contains("ভিডিও") })
    }

    @Test func scriptScenesSplitOnBanglaDanda() {
        #expect(ScriptToVideoEngine.scenes(from: "প্রথম বাক্য। দ্বিতীয় বাক্য! Third one?") ==
                ["প্রথম বাক্য।", "দ্বিতীয় বাক্য!", "Third one?"])
        #expect(ScriptToVideoEngine.scenes(from: "One.\n\nTwo") == ["One.", "Two"])
    }

    // MARK: Music video

    @Test(arguments: VisualizerLayer.Style.allCases)
    func musicVisualizer(style: VisualizerLayer.Style) async throws {
        let song = try Fixtures.music(seconds: 6)
        let photo = try Fixtures.image("cover", size: CGSize(width: 1600, height: 900), color: RGBA(r: 0.15, g: 0.1, b: 0.25))
        let levels = try await AudioLevels.analyze(url: song, fps: 30)
        #expect(abs(levels.frames.count - 180) < 10)
        #expect(Set(levels.frames.map { $0.reduce(0, +) }).count > 20, "levels do not change over time")

        let (p, audio) = MusicVideo.project(image: photo, audio: song, duration: 6, style: style, aspect: .landscape16x9)
        let withBars = FrameRenderer(project: p); withBars.audioLevels = [audio.id: levels]
        let without = FrameRenderer(project: p)
        var differs: [Double] = []
        for t in [1.0, 2.6] {
            let a = try Fixtures.snapshot(withBars.render(time: t, sources: [:]), size: p.canvasSize, name: "music-\(style.rawValue)-\(t)")
            let b = try Fixtures.snapshot(without.render(time: t, sources: [:]), size: p.canvasSize, name: "music-none")
            var hits = 0, total = 0
            for y in stride(from: 0, to: 1080, by: 12) { for x in stride(from: 0, to: 1920, by: 12) {
                let pa = Fixtures.pixel(a, x: x, y: y), pb = Fixtures.pixel(b, x: x, y: y)
                total += 1; if abs(pa.r - pb.r) + abs(pa.g - pb.g) + abs(pa.b - pb.b) > 60 { hits += 1 }
            }}
            differs.append(Double(hits) / Double(total))
        }
        #expect(differs.allSatisfy { $0 > 0.003 }, "visualizer not drawn: \(differs)")
        #expect(differs[0] != differs[1], "visualizer does not move with the music")

        if style == .bars {
            let out = try Fixtures.folder("exports").appendingPathComponent("music.mp4")
            try await Exporter.exportVideo(p, preset: Self.preset("youtube-1080"), reframe: .fit, to: out, audioLevels: [audio.id: levels]) { _ in }
            let asset = AVURLAsset(url: out)
            #expect(!(try await asset.loadTracks(withMediaType: .audio)).isEmpty)
            #expect(abs(try await asset.load(.duration).seconds - 6) < 0.2)
            let frame = try await Fixtures.frame(of: out, at: 2)
            try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: 1920, height: 1080), name: "music-export")
        }
    }

    // MARK: Phone videos

    /// Regression: portrait phone videos (stored sideways with a rotation flag) were drawn sideways.
    @Test func portraitPhoneVideoIsUpright() async throws {
        let src = try await Fixtures.numberedVideo("phone", seconds: 1, size: CGSize(width: 320, height: 180),
                                                    greenScreen: true, portraitPhone: true)
        var p = Project(); p.aspect = .portrait9x16
        let item = MediaItem(url: src, kind: .video, duration: 1)
        p.media = [item]
        p.tracks[0].clips = [Clip(content: .media(item.id), start: 0, duration: 1)]
        let out = try Fixtures.folder("exports").appendingPathComponent("phone.mp4")
        try await Exporter.exportVideo(p, preset: Self.preset("master"), reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let frame = try await Fixtures.frame(of: out, at: 0.5)
        try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: frame.width, height: frame.height), name: "phone-video")
        // Upright, the 180x320 picture fills the 1080x1920 canvas; sideways it would be a strip in the middle.
        let top = Fixtures.pixel(frame, x: 540, y: 150)
        #expect(top.g > 150 && top.r < 80, "top of a portrait video is not green screen: \(top)")
    }

    // MARK: Screen recording cursor effects

    static func cursorTrack() -> CursorTrack {
        var t = CursorTrack()
        for i in 0...60 { t.samples.append(CursorSample(t: Double(i) / 20, x: 0.2 + 0.6 * Double(i) / 60, y: 0.5)) }
        t.clicks = [ClickEvent(t: 1.0, x: 0.4, y: 0.5)]
        return t
    }

    @Test(arguments: [CursorFX.ClickStyle.ripple, .pulse, .spotlight])
    func cursorEffects(click: CursorFX.ClickStyle) throws {
        let size = CGSize(width: 1920, height: 1080)
        let frame = CIImage(color: CIColor(red: 0.5, green: 0.5, blue: 0.5)).cropped(to: CGRect(origin: .zero, size: size))
        let base = try Fixtures.snapshot(frame, size: size, name: "cursor-base")
        var fx = CursorFX(); fx.click = click; fx.autoZoom = false
        let track = Self.cursorTrack()
        let img = try Fixtures.snapshot(CursorFXRenderer.apply(fx, track: track, to: frame, localTime: 1.2), size: size,
                                        name: "cursor-\(click.rawValue)")
        let cursorAt = track.position(at: 1.2)!
        let cx = Int(cursorAt.x * 1920), cy = Int(cursorAt.y * 1080)
        // Highlight ring around the cursor: it spans 0.8–1.4 × (2.5% of 1080 px), so its middle is about 30 px out.
        let ring = Fixtures.pixel(img, x: cx + 30, y: cy), plain = Fixtures.pixel(base, x: cx + 30, y: cy)
        #expect(ring.r - plain.r > 40 && plain.b - ring.b > 40, "no yellow highlight ring near the cursor: \(ring) vs \(plain)")
        // Regression: rings used to be drawn as filled squares. Just outside the ring is untouched.
        let outside = Fixtures.pixel(img, x: cx + 90, y: cy - 90)
        if click != .spotlight { #expect(abs(outside.r - plain.r) < 6, "effect spills outside its ring: \(outside)") }
        let inside = Fixtures.pixel(img, x: cx, y: cy)
        #expect(abs(inside.r - plain.r) < 10 || click == .spotlight, "highlight ring should leave the cursor visible: \(inside)")
        switch click {
        case .spotlight:
            #expect(Fixtures.pixel(img, x: 100, y: 100).r < plain.r - 30, "spotlight should darken the rest")
        case .ripple, .pulse:
            let near = Fixtures.fractionDifferent(img, in: CGRect(x: 768 - 150, y: 540 - 150, width: 300, height: 300),
                                                  from: (plain.r, plain.g, plain.b), tolerance: 30)
            #expect(near > 0.02, "no click effect around the click")
        case .none: break
        }
    }

    @Test func autoZoomFollowsClicks() throws {
        let size = CGSize(width: 1920, height: 1080)
        // Left half black, right half white: zooming in at x = 0.4 pushes the edge to the right.
        let left = CIImage(color: .black).cropped(to: CGRect(x: 0, y: 0, width: 960, height: 1080))
        let frame = left.composited(over: CIImage(color: .white).cropped(to: CGRect(origin: .zero, size: size)))
        var fx = CursorFX(); fx.highlight = .none; fx.click = .none
        var track = CursorTrack()          // cursor resting where it clicked, at x = 0.4
        track.samples = [CursorSample(t: 0, x: 0.4, y: 0.5), CursorSample(t: 5, x: 0.4, y: 0.5)]
        track.clicks = [ClickEvent(t: 1.0, x: 0.4, y: 0.5)]
        let before = try Fixtures.snapshot(CursorFXRenderer.apply(fx, track: track, to: frame, localTime: 0.5), size: size, name: "zoom-before")
        let during = try Fixtures.snapshot(CursorFXRenderer.apply(fx, track: track, to: frame, localTime: 1.8), size: size, name: "zoom-during")
        let after = try Fixtures.snapshot(CursorFXRenderer.apply(fx, track: track, to: frame, localTime: 4), size: size, name: "zoom-after")
        #expect(Fixtures.pixel(before, x: 1000, y: 540).r > 200)
        #expect(Fixtures.pixel(during, x: 1000, y: 540).r < 50, "no zoom 0.8 s after the click")
        #expect(Fixtures.pixel(after, x: 1000, y: 540).r > 200, "zoom did not end")
    }

    @Test func cursorEffectsOnRecordedVideoExport() async throws {
        let src = try await Fixtures.numberedVideo("screen", seconds: 2, size: CGSize(width: 640, height: 360))
        var p = Project()
        var item = MediaItem(url: src, kind: .video, duration: 2)
        item.cursor = Self.cursorTrack()
        p.media = [item]
        var clip = Clip(content: .media(item.id), start: 0, duration: 2)
        clip.cursorFX = CursorFX()
        p.tracks[0].clips = [clip]
        let out = try Fixtures.folder("exports").appendingPathComponent("screen.mp4")
        try await Exporter.exportVideo(p, preset: Self.preset("youtube-1080"), reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let frame = try await Fixtures.frame(of: out, at: 1.2)
        try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: 1920, height: 1080), name: "screen-export")
        // Zoomed in around the click and drawing the yellow highlight somewhere.
        let yellow = Fixtures.fractionDifferent(frame, in: CGRect(x: 0, y: 0, width: 1920, height: 1080),
                                                from: (Fixtures.pixel(frame, x: 5, y: 5).r, Fixtures.pixel(frame, x: 5, y: 5).g,
                                                       Fixtures.pixel(frame, x: 5, y: 5).b), tolerance: 80)
        #expect(yellow > 0.001)
    }
}
