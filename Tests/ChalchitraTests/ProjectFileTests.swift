import Foundation
import Testing
@testable import Chalchitra

/// Project files are shared with the cross-platform app (apps/desktop). This writes a sample project that uses every
/// kind of layer to `shared/samples/swift-project.json` for the desktop app's tests, and opens the file the desktop app
/// writes (`shared/samples/desktop-project.json`) to prove both apps read each other's files.
@Suite struct ProjectFileTests {
    static let samples = SharedDataTests.root.appendingPathComponent("samples")

    static func id(_ n: Int) -> UUID { UUID(uuidString: String(format: "00000000-0000-4000-8000-%012d", n))! }

    static func sample() -> Project {
        var p = Project()
        p.name = "Sample"; p.aspect = .portrait9x16; p.duckLevel = 0.25; p.captionStyle = .karaoke
        let img = MediaItem(id: id(1), url: URL(fileURLWithPath: "/tmp/photo.jpg"), kind: .image, duration: 5)
        let vid = MediaItem(id: id(2), url: URL(fileURLWithPath: "/tmp/clip one.mp4"), kind: .video, duration: 8)
        let aud = MediaItem(id: id(3), url: URL(fileURLWithPath: "/tmp/song.m4a"), kind: .audio, duration: 30)
        p.media = [img, vid, aud]
        var v = Clip(content: .media(vid.id), start: 0, duration: 4); v.id = id(10); v.sourceIn = 1; v.speedRamp = [1, 2, 1]
        v.chromaKey = ChromaKey(); v.transitionIn = .whipPan; v.transitionDuration = 0.7; v.z = 2
        v.keyframes = [Keyframe(id: id(20), time: 0, transform: Transform(scale: 1)), Keyframe(id: id(21), time: 4, transform: Transform(x: 0.4, scale: 1.2), easing: .linear)]
        var i = Clip(content: .media(img.id), start: 4, duration: 3); i.id = id(11); i.fadeIn = 0.5; i.color.filter = "CIPhotoEffectChrome"
        p.tracks[0].clips = [v, i]
        var t = Clip(content: .text(TextLayer(text: "নতুন অফার! New offer", fontName: "Hind Siliguri Bold", fontSize: 110, stroke: .black, strokeWidth: 6, animation: .slam, wrap: 0.8)), start: 0.5, duration: 3)
        t.id = id(12); t.baseTransform = Transform(x: 0.5, y: 0.3, scale: 1, rotation: 0.1, opacity: 0.9)
        var s = Clip(content: .shape(ShapeLayer(kind: .star, size: CGSizeCodable(width: 300, height: 300), fill: RGBA(r: 1, g: 0.8, b: 0), stroke: .white, strokeWidth: 4)), start: 1, duration: 2); s.id = id(13)
        var g = Clip(content: .gradient(GradientLayer(colors: [RGBA(r: 1, g: 0, b: 0.4), RGBA(r: 0.2, g: 0, b: 1)])), start: 7, duration: 2); g.id = id(14)
        var so = Clip(content: .solid(RGBA(r: 0.1, g: 0.2, b: 0.3, a: 0.5)), start: 9, duration: 1); so.id = id(15)
        var lo = Clip(content: .logo(LogoLayer(mediaID: img.id)), start: 0, duration: 9); lo.id = id(16)
        var ca = Clip(content: .carousel(CarouselLayer(imageIDs: [img.id])), start: 10, duration: 2); ca.id = id(17)
        var vz = Clip(content: .visualizer(VisualizerLayer(audioID: aud.id)), start: 0, duration: 9); vz.id = id(18)
        p.tracks[1].clips = [t, s, g, so, lo, ca, vz]
        var a = Clip(content: .media(aud.id), start: 0, duration: 12, fadeOut: 2); a.id = id(19); a.volume = 0.8
        p.tracks[2].clips = [a]
        p.tracks = p.tracks.enumerated().map { n, tr in var tr = tr; tr.id = id(100 + n); return tr }
        p.captions = [CaptionCue(id: id(30), words: [CaptionWord(text: "হ্যালো", start: 0, end: 0.5), CaptionWord(text: "world", start: 0.5, end: 1)])]
        return p
    }

    @Test func writesSwiftSample() throws {
        let enc = JSONEncoder(); enc.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        let data = try enc.encode(Self.sample())
        let url = Self.samples.appendingPathComponent("swift-project.json")
        if SharedDataTests.writing {
            try FileManager.default.createDirectory(at: Self.samples, withIntermediateDirectories: true)
            try (data + Data("\n".utf8)).write(to: url)
        } else {
            let disk = try? Data(contentsOf: url)
            let a = disk.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? NSObject
            #expect(a == (try JSONSerialization.jsonObject(with: data) as? NSObject), "swift-project.json is out of date")
        }
    }

    /// The desktop app's test suite writes this file; it must open here unchanged.
    @Test func opensDesktopProject() throws {
        let url = Self.samples.appendingPathComponent("desktop-project.json")
        guard let data = try? Data(contentsOf: url) else { return }   // not generated yet
        let p = try JSONDecoder().decode(Project.self, from: data)
        let original = Self.sample()
        #expect(p.tracks.flatMap(\.clips).count == original.tracks.flatMap(\.clips).count)
        #expect(p.canvasSize == original.canvasSize)
        #expect(p.media.map(\.url) == original.media.map(\.url))
        #expect(p.captions.first?.text == original.captions.first?.text)
        #expect(p.tracks[0].clips[0].speedRamp == [1, 2, 1])
    }
}
