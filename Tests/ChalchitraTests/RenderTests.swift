import AVFoundation
import CoreImage
import Foundation
import Testing
@testable import Chalchitra

/// Renders frames of each visual feature, saves them as PNGs (see Fixtures.snapshotFolder)
/// and checks pixels so a blank or broken layer fails the test.
@Suite(.serialized) struct RenderTests {
    static let bg = RGBA(r: 0.1, g: 0.2, b: 0.5)
    /// The background as it comes out of the renderer (colour management changes the raw values).
    static let bgPixel: (Int, Int, Int) = {
        let cg = try! render(project(), at: 0, name: "background")
        let p = Fixtures.pixel(cg, x: 10, y: 10)
        return (p.r, p.g, p.b)
    }()

    static func near(_ p: (r: Int, g: Int, b: Int, a: Int), _ q: (Int, Int, Int), _ tol: Int = 12) -> Bool {
        abs(p.r - q.0) <= tol && abs(p.g - q.1) <= tol && abs(p.b - q.2) <= tol
    }

    static func project(_ aspect: AspectPreset = .landscape16x9) -> Project {
        var p = Project(); p.aspect = aspect
        p.tracks[0].clips = [Clip(content: .solid(bg), start: 0, duration: 4)]
        return p
    }

    static func render(_ p: Project, at t: Double, name: String) throws -> CGImage {
        let r = FrameRenderer(project: p)
        return try Fixtures.snapshot(r.render(time: t, sources: [:]), size: p.aspect.size, name: name)
    }

    @Test(arguments: ShapeKind.allCases)
    func shapesDraw(kind: ShapeKind) throws {
        var p = Self.project()
        p.tracks[1].clips = [Clip(content: .shape(ShapeLayer(kind: kind)), start: 0, duration: 4)]
        let cg = try Self.render(p, at: 1, name: "shape-\(kind.rawValue)")
        let center = CGRect(x: 760, y: 440, width: 400, height: 200)
        let minCoverage = kind == .line ? 0.01 : 0.05     // a line is only 8 px thick
        #expect(Fixtures.fractionDifferent(cg, in: center, from: Self.bgPixel) > minCoverage, "shape \(kind) not visible")
        #expect(Fixtures.fractionDifferent(cg, in: CGRect(x: 0, y: 0, width: 300, height: 200), from: Self.bgPixel) < 0.01)
    }

    @Test(arguments: TextAnimation.allCases)
    func textAnimationsEndFullyVisible(animation: TextAnimation) throws {
        var p = Self.project()
        p.tracks[1].clips = [Clip(content: .text(TextLayer(text: "বাংলা Text", animation: animation)), start: 0, duration: 4)]
        _ = try Self.render(p, at: 0.25, name: "text-\(animation.rawValue)-mid")
        let end = try Self.render(p, at: 3, name: "text-\(animation.rawValue)-end")
        #expect(Fixtures.fractionDifferent(end, in: CGRect(x: 660, y: 470, width: 600, height: 140), from: Self.bgPixel) > 0.05)
    }

    @Test(arguments: TransitionKind.allCases)
    func transitionsSettleToTheClip(kind: TransitionKind) throws {
        var p = Self.project()
        var c = Clip(content: .solid(RGBA(r: 1, g: 0.5, b: 0)), start: 1, duration: 3)
        c.transitionIn = kind
        p.tracks[1].clips = [c]
        _ = try Self.render(p, at: 1.2, name: "transition-\(kind.rawValue)-mid")
        let end = Fixtures.pixel(try Self.render(p, at: 2, name: "transition-\(kind.rawValue)-end"), x: 960, y: 540)
        var plain = p; plain.tracks[1].clips[0].transitionIn = .none
        let expected = Fixtures.pixel(try Self.render(plain, at: 2, name: "transition-reference"), x: 960, y: 540)
        #expect(Self.near(end, (expected.r, expected.g, expected.b), 3), "\(kind) left \(end) after it ended, expected \(expected)")
    }

    @Test func keyframesMoveScaleAndFade() throws {
        var p = Self.project()
        var c = Clip(content: .shape(ShapeLayer(kind: .rectangle, size: CGSizeCodable(width: 200, height: 200))), start: 0, duration: 4)
        c.keyframes = [Keyframe(time: 0, transform: Transform(x: 0.2, y: 0.5), easing: .linear),
                       Keyframe(time: 2, transform: Transform(x: 0.8, y: 0.5, scale: 2, opacity: 0.5), easing: .linear)]
        p.tracks[1].clips = [c]
        let start = try Self.render(p, at: 0, name: "keyframe-0s")
        let mid = try Self.render(p, at: 1, name: "keyframe-1s")
        let end = try Self.render(p, at: 3, name: "keyframe-3s")
        // The default shape is yellow: strong red channel, little blue.
        #expect(Fixtures.pixel(start, x: 384, y: 540).r > 200)                 // at x = 0.2
        #expect(Self.near(Fixtures.pixel(start, x: 960, y: 540), Self.bgPixel))
        #expect(Fixtures.pixel(mid, x: 960, y: 540).r > 200)                   // halfway: x = 0.5
        let faded = Fixtures.pixel(end, x: 1536, y: 540)                       // x = 0.8, 50% opacity over blue
        #expect(faded.r > 120 && faded.r < 220 && faded.b > 70, "opacity 0.5 gave \(faded)")
        #expect(Fixtures.pixel(end, x: 1536 + 180, y: 540).r > 120)           // scale 2: 400 px wide
    }

    @Test func greenScreenRemovesGreenAndKeepsSubject() async throws {
        let url = try Fixtures.image("greenscreen", size: CGSize(width: 640, height: 360),
                                     color: RGBA(r: 0, g: 0.86, b: 0), square: RGBA(r: 0.9, g: 0, b: 0))
        var p = Self.project()
        let item = MediaItem(url: url, kind: .image, duration: 4)
        p.media = [item]
        var c = Clip(content: .media(item.id), start: 0, duration: 4)
        c.chromaKey = ChromaKey()
        p.tracks[1].clips = [c]
        let cg = try Self.render(p, at: 1, name: "green-screen")
        let edge = Fixtures.pixel(cg, x: 300, y: 300)      // inside the image, outside the red square
        #expect(Self.near(edge, Self.bgPixel), "green not removed: \(edge)")
        let center = Fixtures.pixel(cg, x: 960, y: 540)
        #expect(center.r > 200 && center.g < 60, "subject lost: \(center)")
    }

    @Test(arguments: CarouselLayer.Layout.allCases)
    func carouselShowsCards(layout: CarouselLayer.Layout) throws {
        let colors = [RGBA(r: 0.9, g: 0.2, b: 0.2), RGBA(r: 0.2, g: 0.8, b: 0.3), RGBA(r: 0.95, g: 0.8, b: 0.1), RGBA(r: 0.7, g: 0.3, b: 0.9)]
        var p = Self.project()
        p.media = try colors.enumerated().map { i, c in
            MediaItem(url: try Fixtures.image("card\(i)", size: CGSize(width: 600, height: 800), color: c, label: "\(i + 1)"), kind: .image, duration: 4)
        }
        p.tracks[1].clips = [Clip(content: .carousel(CarouselLayer(imageIDs: p.media.map(\.id), layout: layout)), start: 0, duration: 4)]
        for t in [0.0, 1.0, 2.0] {
            let cg = try Self.render(p, at: t, name: "carousel-\(layout.rawValue)-\(Int(t))s")
            #expect(Fixtures.fractionDifferent(cg, in: CGRect(x: 560, y: 240, width: 800, height: 600), from: Self.bgPixel) > 0.3)
        }
    }

    @Test func colorPresetsChangeTheImage() throws {
        var p = Self.project()
        var c = Clip(content: .solid(RGBA(r: 0.9, g: 0.3, b: 0.1)), start: 0, duration: 4)
        c.color.filter = "CIPhotoEffectMono"
        p.tracks[1].clips = [c]
        let px = Fixtures.pixel(try Self.render(p, at: 1, name: "color-mono"), x: 960, y: 540)
        #expect(abs(px.r - px.g) < 6 && abs(px.g - px.b) < 6, "mono filter left color: \(px)")
    }

    /// A 2x speed clip shows source frame 2t at timeline time t, in the exported file.
    @Test func speedChangePlaysFaster() async throws {
        let src = try await Fixtures.numberedVideo("numbered", seconds: 4)
        var p = Project()
        let item = MediaItem(url: src, kind: .video, duration: 4)
        p.media = [item]
        var c = Clip(content: .media(item.id), start: 0, duration: 2)
        c.speed = 2
        p.tracks[0].clips = [c]
        let out = try Fixtures.folder("exports").appendingPathComponent("speed.mp4")
        try await Exporter.exportVideo(p, preset: PlatformPreset.all.first { $0.id == "master" }!, reframe: .fit, to: out, audioLevels: [:]) { _ in }
        #expect(abs(try await AVURLAsset(url: out).load(.duration).seconds - 2) < 0.15)
        // timeline 0.25s -> source 0.5s -> frame 15 -> gray 120
        let frame = try await Fixtures.frame(of: out, at: 0.25)
        let g = Fixtures.pixel(frame, x: frame.width / 2, y: frame.height / 2).g
        #expect(abs(g - 120) < 20, "expected source frame 15 (gray 120), got \(g)")
    }

    @Test func greenScreenVideoExports() async throws {
        let src = try await Fixtures.numberedVideo("green", seconds: 2, greenScreen: true)
        var p = Self.project()
        let item = MediaItem(url: src, kind: .video, duration: 2)
        p.media = [item]
        var c = Clip(content: .media(item.id), start: 0, duration: 2)
        c.chromaKey = ChromaKey()
        p.tracks[1].clips = [c]
        let out = try Fixtures.folder("exports").appendingPathComponent("green.mp4")
        try await Exporter.exportVideo(p, preset: PlatformPreset.all.first { $0.id == "youtube-1080" }!, reframe: .fit, to: out, audioLevels: [:]) { _ in }
        let frame = try await Fixtures.frame(of: out, at: 1)
        try Fixtures.snapshot(CIImage(cgImage: frame), size: CGSize(width: frame.width, height: frame.height), name: "green-screen-video")
        let edge = Fixtures.pixel(frame, x: 400, y: 540)      // inside the clip area, outside the red square
        #expect(edge.g < 90 && edge.b > 90, "green showed through: \(edge)")
        #expect(Fixtures.pixel(frame, x: 960, y: 540).r > 180)
    }
}
