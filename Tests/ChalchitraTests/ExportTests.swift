import AppKit
import AVFoundation
import Foundation
import Testing
@testable import Chalchitra

/// Renders a small project to several platform shapes and checks each file really has
/// the platform's size, a video track and the expected length.
@Suite(.serialized) struct ExportTests {
    static func sampleProject() -> Project {
        var p = Project()
        p.name = "Export Test: 16/9?"
        p.tracks[0].clips = [Clip(content: .solid(RGBA(r: 0.1, g: 0.3, b: 0.6)), start: 0, duration: 2)]
        p.tracks[1].clips = [
            Clip(content: .text(TextLayer(text: "চলচ্চিত্র Studio")), start: 0, duration: 2),
            Clip(content: .shape(ShapeLayer(kind: .roundedRect)), start: 0.5, duration: 1.5),
        ]
        return p
    }

    static let runFolder = UUID().uuidString

    static func outputFolder() throws -> URL {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent("chalchitra-export-tests/\(runFolder)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    @Test(arguments: ["youtube-1080", "fb-reels", "ig-feed", "ig-square", "pinterest", "master"])
    func exportsAtPlatformSize(presetID: String) async throws {
        let project = Self.sampleProject()
        let preset = try #require(PlatformPreset.all.first { $0.id == presetID })
        let url = try Self.outputFolder().appendingPathComponent(Exporter.fileName(project, preset))
        try await Exporter.exportVideo(project, preset: preset, reframe: .blurFill, to: url, audioLevels: [:]) { _ in }

        let asset = AVURLAsset(url: url)
        let track = try #require(try await asset.loadTracks(withMediaType: .video).first)
        let size = try await track.load(.naturalSize)
        let expected = preset.resolved(for: project)
        #expect(Int(size.width) == expected.width)
        #expect(Int(size.height) == expected.height)
        let seconds = try await asset.load(.duration).seconds
        #expect(abs(seconds - project.duration) < 0.2)
    }

    @Test func exportsFramesAsPNGAndJPG() async throws {
        let project = Self.sampleProject()
        let reels = try #require(PlatformPreset.all.first { $0.id == "fb-reels" })
        for format in Exporter.ImageFormat.allCases {
            let url = try Self.outputFolder().appendingPathComponent("frame.\(format.rawValue)")
            try await Exporter.exportFrame(project, at: 1, format: format, preset: reels, reframe: .fit, to: url, audioLevels: [:])
            let image = try #require(NSImage(contentsOf: url)?.cgImage(forProposedRect: nil, context: nil, hints: nil))
            #expect(image.width == 1080 && image.height == 1920)
        }
    }

    @Test func cancellingStopsAndRemovesThePartialFile() async throws {
        var project = Self.sampleProject()
        project.tracks[0].clips[0].duration = 120   // long enough to still be running when cancelled
        let preset = try #require(PlatformPreset.all.first { $0.id == "youtube-1080" })
        let url = try Self.outputFolder().appendingPathComponent("cancelled.mp4")
        let task = Task {
            try await Exporter.exportVideo(project, preset: preset, reframe: .fit, to: url, audioLevels: [:]) { _ in }
        }
        try await Task.sleep(nanoseconds: 1_500_000_000)
        task.cancel()
        let result = await task.result
        #expect(throws: CancellationError.self) { try result.get() }
        #expect(!FileManager.default.fileExists(atPath: url.path))
        let leftovers = try FileManager.default.contentsOfDirectory(atPath: url.deletingLastPathComponent().path)
            .filter { $0.hasPrefix("cancelled.mp4") }
        #expect(leftovers.isEmpty)
    }

    @Test func fileNamesAreSafe() {
        #expect(Exporter.safeName("a/b:c*?\"<>|d") == "a-b-c------d")
        #expect(Exporter.safeName("   ") == "Untitled")
        #expect(Exporter.safeName("বাংলা ভিডিও") == "বাংলা ভিডিও")
    }
}
