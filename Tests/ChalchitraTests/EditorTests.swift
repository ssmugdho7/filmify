import AVFoundation
import CoreImage
import Foundation
import Testing
@testable import Chalchitra

/// Phase 2 editor features: speed ramps, layer order, logos, caption editing, custom canvas, text presets, Brand Kit.
@Suite(.serialized) struct EditorTests {
    static let master = PlatformPreset.all.first { $0.id == "master" }!

    // MARK: Speed ramp

    @Test func speedRampMathIsConsistent() {
        var c = Clip(content: .solid(.black), start: 0, duration: 4)   // 4 s of source at 1x
        c.setSpeedRamp([0.5, 2])
        #expect(abs(c.sourceSpan - 4) < 1e-9, "source span must not change")
        // Speed rises linearly 0.5 → 2, so length = 4 · ∫du/v = 4 · ln(4)/1.5.
        #expect(abs(c.duration - 4 * log(4) / 1.5) < 0.01, "got \(c.duration)")
        let slices = SpeedRamp.slices(c.speedRamp!, sourceSpan: c.sourceSpan)
        #expect(abs(slices.map(\.outputLength).reduce(0, +) - c.duration) < 1e-9)
        // Monotonic and covers the whole source.
        var last = -1.0
        for t in stride(from: 0.0, through: c.duration, by: 0.05) {
            let s = c.sourceTime(atLocal: t); #expect(s >= last); last = s
        }
        #expect(abs(c.sourceTime(atLocal: c.duration) - 4) < 0.01)
        // Slow at the start: the first second of timeline covers less than a second of source.
        #expect(c.sourceTime(atLocal: 1) < 0.8)
        c.setSpeedRamp(nil)
        #expect(abs(c.duration - 4) < 1e-9 && c.speedRamp == nil)
    }

    @Test func speedRampExportShowsTheRightFrames() async throws {
        let src = try await Fixtures.numberedVideo("numbered-ramp", seconds: 4)
        var p = Project()
        let item = MediaItem(url: src, kind: .video, duration: 4)
        p.media = [item]
        var c = Clip(content: .media(item.id), start: 0, duration: 4)
        c.setSpeedRamp([0.5, 2])
        p.tracks[0].clips = [c]
        let out = try Fixtures.folder("exports").appendingPathComponent("speed-ramp.mp4")
        try await Exporter.exportVideo(p, preset: Self.master, reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let len = try await AVURLAsset(url: out).load(.duration).seconds
        #expect(abs(len - c.duration) < 0.15, "exported \(len)s, clip is \(c.duration)s")
        var checked = 0
        for t in stride(from: 0.3, to: c.duration - 0.3, by: 0.37) {
            let frameIndex = Int((c.sourceTime(atLocal: t) * 30).rounded()) % 30
            guard (4...25).contains(frameIndex) else { continue }      // gray wraps every 30 frames
            let img = try await Fixtures.frame(of: out, at: t)
            let g = Fixtures.pixel(img, x: img.width / 2, y: img.height / 2).g
            #expect(abs(g - frameIndex * 8) <= 24, "at \(t)s expected source frame \(frameIndex) (gray \(frameIndex * 8)), got \(g)")
            checked += 1
        }
        #expect(checked >= 4)
    }

    @Test func splittingARampedClipKeepsTheSource() async {
        await MainActor.run {
            let state = AppState()
            var c = Clip(content: .solid(.black), start: 0, duration: 4)
            c.setSpeedRamp([0.5, 2])
            state.project.tracks[0].clips = [c]
            state.selectedClipID = c.id
            state.playhead = c.duration / 2
            state.splitAtPlayhead()
            let parts = state.project.tracks[0].clips
            #expect(parts.count == 2)
            #expect(abs(parts[0].sourceSpan + parts[1].sourceSpan - 4) < 0.01)
            #expect(abs(parts[1].sourceIn - c.sourceTime(atLocal: c.duration / 2)) < 0.01)
        }
    }

    // MARK: Layer order

    @Test func bringToFrontAndSendToBack() throws {
        var p = RenderTests.project()
        let red = Clip(content: .shape(ShapeLayer(kind: .rectangle, size: CGSizeCodable(width: 600, height: 600), fill: RGBA(r: 1, g: 0, b: 0))), start: 0, duration: 4)
        let green = Clip(content: .shape(ShapeLayer(kind: .rectangle, size: CGSizeCodable(width: 600, height: 600), fill: RGBA(r: 0, g: 1, b: 0))), start: 0, duration: 4)
        p.tracks[1].clips = [red, green]            // green is drawn last, so on top
        func top(_ name: String) throws -> (r: Int, g: Int, b: Int, a: Int) {
            Fixtures.pixel(try RenderTests.render(p, at: 1, name: name), x: 960, y: 540)
        }
        #expect(try top("layers-default").g > 200)
        p.moveLayer(red.id, .front)
        #expect(try top("layers-red-front").r > 200)
        p.moveLayer(red.id, .back)
        #expect(try top("layers-red-back").g > 200)
        // "Back" also put it behind the background, so it takes two steps forward to pass the green square.
        p.moveLayer(red.id, .forward)
        #expect(try top("layers-red-forward-1").g > 200)
        p.moveLayer(red.id, .forward)
        #expect(try top("layers-red-forward").r > 200)
        // A clip on the bottom track can be brought above the overlay track.
        var q = RenderTests.project()
        q.tracks[1].clips = [green]
        var bottom = red; bottom.id = UUID()
        q.tracks[0].clips.append(bottom)
        q.moveLayer(bottom.id, .front)
        p = q
        #expect(try top("layers-track-front").r > 200)
    }

    // MARK: Logo

    @Test(arguments: LogoLayer.Corner.allCases)
    func logoSitsInItsCorner(corner: LogoLayer.Corner) throws {
        let url = try Fixtures.image("logo", size: CGSize(width: 400, height: 400), color: RGBA(r: 1, g: 0.9, b: 0))
        var p = RenderTests.project()
        let item = MediaItem(url: url, kind: .image, duration: 5)
        p.media.append(item)
        let ti = p.logoTrackIndex()
        p.tracks[ti].clips = [Clip(content: .logo(LogoLayer(mediaID: item.id, corner: corner)), start: 0, duration: 4)]
        let cg = try RenderTests.render(p, at: 2, name: "logo-\(corner.rawValue)")
        // Logo is 16% of 1080 = ~173 px wide, 4% (~43 px) from the edges. Image y runs top-down.
        let inset = 43 + 86
        let expected: (Int, Int)
        switch corner {
        case .topLeft: expected = (inset, inset)
        case .topRight: expected = (1920 - inset, inset)
        case .bottomLeft: expected = (inset, 1080 - inset)
        case .bottomRight: expected = (1920 - inset, 1080 - inset)
        case .center: expected = (960, 540)
        }
        let px = Fixtures.pixel(cg, x: expected.0, y: expected.1)
        #expect(px.r > 200 && px.g > 180 && px.b < 90, "\(corner): logo not at \(expected), got \(px)")
        // Intro: at t = 0 the pop-in logo is not visible yet.
        let start = Fixtures.pixel(try RenderTests.render(p, at: 0, name: "logo-\(corner.rawValue)-start"), x: expected.0, y: expected.1)
        #expect(RenderTests.near(start, RenderTests.bgPixel, 20))
    }

    @Test func watermarkIsFaint() throws {
        let url = try Fixtures.image("logo-white", size: CGSize(width: 300, height: 300), color: .white)
        var p = RenderTests.project()
        let item = MediaItem(url: url, kind: .image, duration: 5)
        p.media.append(item)
        let ti = p.logoTrackIndex()
        p.tracks[ti].clips = [Clip(content: .logo(.watermark(item.id)), start: 0, duration: 4)]
        let cg = try RenderTests.render(p, at: 0, name: "watermark")
        let px = Fixtures.pixel(cg, x: 1920 - 32 - 65, y: 1080 - 32 - 65)
        #expect(px.r > RenderTests.bgPixel.0 + 60 && px.r < 235, "watermark should be half-transparent white, got \(px)")
    }

    // MARK: Captions

    static func cue(_ words: [String], from start: Double, step: Double = 0.5) -> CaptionCue {
        CaptionCue(words: words.enumerated().map { i, w in CaptionWord(text: w, start: start + Double(i) * step, end: start + Double(i + 1) * step) })
    }

    @Test func captionEditing() {
        var cues = [Self.cue(["helo", "wrld"], from: 1), Self.cue(["second", "line", "here"], from: 3)]
        let a = cues[0].id, b = cues[1].id
        CaptionEditing.setText(&cues, id: a, text: "hello beautiful world")
        #expect(cues[0].text == "hello beautiful world")
        #expect(abs(cues[0].start - 1) < 1e-9 && abs(cues[0].end - 2) < 1e-9, "timing span kept")
        CaptionEditing.trim(&cues, id: a, start: -0.5, end: 0.5)
        #expect(abs(cues[0].start - 0.5) < 1e-9 && abs(cues[0].end - 2.5) < 1e-9)
        CaptionEditing.shift(&cues, id: b, by: 1)
        #expect(abs(cues[1].start - 4) < 1e-9)
        CaptionEditing.split(&cues, id: b)
        #expect(cues.count == 3 && cues[1].text == "second" && cues[2].text == "line here")
        CaptionEditing.mergeWithNext(&cues, id: cues[1].id)
        #expect(cues.count == 2 && cues[1].text == "second line here")
        CaptionEditing.shift(&cues, id: a, by: -10)
        #expect(cues[0].start == 0, "can't move before 0")
        let added = CaptionEditing.add(&cues, at: 1, text: "new words")
        #expect(cues.first { $0.id == added }!.start >= cues[0].end - 1e-9, "a new cue goes into the next gap")
        CaptionEditing.setText(&cues, id: added, text: "   ")
        #expect(!cues.contains { $0.id == added }, "emptying a cue deletes it")
        #expect(SRT.export(cues).contains("hello beautiful world"))
    }

    @Test func editedCaptionRendersNewText() throws {
        var p = RenderTests.project()
        p.captions = [Self.cue(["wrong"], from: 0, step: 3)]
        CaptionEditing.setText(&p.captions, id: p.captions[0].id, text: "ঠিক করা লেখা")
        let cg = try RenderTests.render(p, at: 1, name: "caption-edited")
        #expect(Fixtures.fractionDifferent(cg, in: CGRect(x: 400, y: 700, width: 1120, height: 300), from: RenderTests.bgPixel) > 0.02)
    }

    // MARK: Canvas

    @Test func customCanvasExportsAtThatSize() async throws {
        var p = RenderTests.project()
        p.customSize = CGSizeCodable(width: 1501, height: 499)    // odd sizes round down to even
        #expect(p.canvasSize == CGSize(width: 1500, height: 498))
        p.tracks[1].clips = [Clip(content: .text(TextLayer(text: "Banner")), start: 0, duration: 1)]
        p.tracks[0].clips[0].duration = 1
        let out = try Fixtures.folder("exports").appendingPathComponent("custom-canvas.mp4")
        try await Exporter.exportVideo(p, preset: Self.master, reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let track = try await AVURLAsset(url: out).loadTracks(withMediaType: .video).first!
        #expect(try await track.load(.naturalSize) == CGSize(width: 1500, height: 498))
    }

    // MARK: Text presets & Brand Kit

    @Test(arguments: TextPreset.all)
    func textPresetsRenderInBothLanguages(preset: TextPreset) throws {
        for bangla in [false, true] {
            var p = RenderTests.project(.portrait9x16)
            p.tracks[1].clips = [preset.clip(at: 0, bangla: bangla, brand: BrandKit())]
            let cg = try RenderTests.render(p, at: min(preset.duration - 0.2, 3), name: "preset-\(preset.id)-\(bangla ? "bn" : "en")")
            let y = Int(preset.y * 1920)
            #expect(Fixtures.fractionDifferent(cg, in: CGRect(x: 0, y: max(y - 120, 0), width: 1080, height: 240), from: RenderTests.bgPixel) > 0.01,
                    "\(preset.id) \(bangla ? "bn" : "en") is not visible")
        }
    }

    @Test func dragIDsRoundTrip() {
        for p in TextPreset.all { #expect(TextPreset.find(p.dragID) == p) }
        #expect(TextPreset.find(UUID().uuidString) == nil)
    }

    @Test func brandKitPersistsAndCopiesTheLogo() throws {
        let folder = try Fixtures.folder("brand-\(UUID().uuidString.prefix(6))")
        let store = BrandKitStore(folder: folder)
        store.kit.name = "Mishti Ghar"
        store.kit.colors[0] = RGBA(r: 0.5, g: 0.1, b: 0.6)
        let logo = try Fixtures.image("brand-logo", size: CGSize(width: 200, height: 100), color: .white)
        try store.setLogo(from: logo)
        let reloaded = BrandKitStore(folder: folder)
        #expect(reloaded.kit.name == "Mishti Ghar")
        #expect(reloaded.kit.color(.primary) == RGBA(r: 0.5, g: 0.1, b: 0.6))
        #expect(reloaded.logoURL != nil && reloaded.logoURL != logo)
        // Presets with a brand role pick up the brand colour.
        let sale = TextPreset.all.first { $0.id == "sale" }!
        #expect(sale.layer(bangla: false, brand: reloaded.kit).background == RGBA(r: 0.5, g: 0.1, b: 0.6))
    }

    @Test func oldProjectFilesStillOpen() throws {
        // A project saved before these features has none of the new keys.
        var p = Project(); p.tracks[0].clips = [Clip(content: .solid(.black), start: 0, duration: 2)]
        var json = try JSONSerialization.jsonObject(with: JSONEncoder().encode(p)) as! [String: Any]
        json.removeValue(forKey: "customSize")
        var tracks = json["tracks"] as! [[String: Any]]
        var clips = tracks[0]["clips"] as! [[String: Any]]
        for k in ["transitionDuration", "speedRamp", "z"] { clips[0].removeValue(forKey: k) }
        tracks[0]["clips"] = clips; json["tracks"] = tracks
        let decoded = try JSONDecoder().decode(Project.self, from: JSONSerialization.data(withJSONObject: json))
        #expect(decoded.tracks[0].clips[0].transitionLength == 0.5 && decoded.customSize == nil)
    }

    @Test func everyUIStringHasBangla() {
        for (k, v) in L10n.strings.merging(L10n.extra, uniquingKeysWith: { a, _ in a }) {
            #expect(!v.1.isEmpty && (v.1 != v.0 || k.hasPrefix("transition.") || v.0.allSatisfy { !$0.isLetter } || ["OK"].contains(v.0)),
                    "\(k) has no Bangla")
        }
        for kind in TransitionKind.allCases { #expect(L10n.extra["transition.\(kind.rawValue)"] != nil, "transition \(kind) unnamed") }
        for a in TextAnimation.allCases { #expect(L10n.extra["anim.\(a.rawValue)"] != nil, "animation \(a) unnamed") }
        #expect(TransitionKind.allCases.count - 1 == 32)
    }
}
