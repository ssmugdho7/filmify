import AVFoundation
import AppKit
import UniformTypeIdentifiers

enum ExportQuality: String, CaseIterable, Identifiable {
    case h264 = "H.264", hevc = "HEVC"
    var id: String { rawValue }
    var preset: String { self == .hevc ? AVAssetExportPresetHEVCHighestQuality : AVAssetExportPresetHighestQuality }
}

enum Exporter {
    static func exportVideo(_ project: Project, aspect: AspectPreset, quality: ExportQuality, to url: URL,
                            audioLevels: [UUID: AudioLevels],
                            progress: @escaping @Sendable (Double) -> Void) async throws {
        var p = project
        p.aspect = aspect
        let built = try await CompositionBuilder.build(p, audioLevels: audioLevels)
        guard let session = AVAssetExportSession(asset: built.composition, presetName: quality.preset) else {
            throw NSError(domain: "Chalchitra", code: 20, userInfo: [NSLocalizedDescriptionKey: "Export not supported"])
        }
        try? FileManager.default.removeItem(at: url)
        session.outputURL = url
        session.outputFileType = .mp4
        session.videoComposition = built.videoComposition
        session.audioMix = built.audioMix
        session.shouldOptimizeForNetworkUse = true
        let timer = Task {
            while !Task.isCancelled { progress(Double(session.progress)); try? await Task.sleep(nanoseconds: 200_000_000) }
        }
        await session.export()
        timer.cancel()
        if let error = session.error { throw error }
        progress(1)
    }

    enum ImageFormat: String, CaseIterable { case png, jpg }

    static func exportFrame(_ project: Project, at time: Double, format: ImageFormat, to url: URL,
                            audioLevels: [UUID: AudioLevels]) async throws {
        let built = try await CompositionBuilder.build(project, audioLevels: audioLevels)
        let gen = AVAssetImageGenerator(asset: built.composition)
        gen.videoComposition = built.videoComposition
        gen.requestedTimeToleranceBefore = .zero
        gen.requestedTimeToleranceAfter = .zero
        let (cg, _) = try await gen.image(at: CMTime(seconds: time, preferredTimescale: 600))
        let type = format == .png ? UTType.png : UTType.jpeg
        guard let dest = CGImageDestinationCreateWithURL(url as CFURL, type.identifier as CFString, 1, nil) else {
            throw NSError(domain: "Chalchitra", code: 21)
        }
        CGImageDestinationAddImage(dest, cg, [kCGImageDestinationLossyCompressionQuality: 0.92] as CFDictionary)
        guard CGImageDestinationFinalize(dest) else { throw NSError(domain: "Chalchitra", code: 22) }
    }
}
