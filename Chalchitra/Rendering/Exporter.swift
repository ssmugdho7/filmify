import AVFoundation
import AppKit
import UniformTypeIdentifiers

/// Renders a project to a file with full control of size, frame rate, codec and bitrate
/// (AVAssetReader → AVAssetWriter, which AVAssetExportSession presets cannot do).
enum Exporter {
    struct Job: Identifiable, Hashable {
        var id: String { preset.id }
        var preset: PlatformPreset
        var reframe: ReframeMode
        var url: URL
    }

    static func exportVideo(_ project: Project, preset rawPreset: PlatformPreset, reframe: ReframeMode, to url: URL,
                            audioLevels: [UUID: AudioLevels], progress: @escaping @Sendable (Double) -> Void) async throws {
        let preset = rawPreset.resolved(for: project)
        let spec = OutputSpec(size: preset.size, fps: preset.fps, reframe: reframe)
        let built = try await CompositionBuilder.build(project, audioLevels: audioLevels, output: spec)
        let asset = built.composition
        let duration = try await asset.load(.duration)

        try? FileManager.default.removeItem(at: url)
        let reader = try AVAssetReader(asset: asset)
        let writer = try AVAssetWriter(outputURL: url, fileType: .mp4)
        writer.shouldOptimizeForNetworkUse = true

        // Video
        let videoTracks = try await asset.loadTracks(withMediaType: .video)
        let vOut = AVAssetReaderVideoCompositionOutput(videoTracks: videoTracks, videoSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
        vOut.videoComposition = built.videoComposition
        reader.add(vOut)
        let codec: AVVideoCodecType = preset.codec == .hevc ? .hevc : .h264
        var compression: [String: Any] = [
            AVVideoAverageBitRateKey: Int(preset.videoBitrateMbps * 1_000_000),
            AVVideoExpectedSourceFrameRateKey: preset.fps,
            AVVideoMaxKeyFrameIntervalKey: preset.fps * 2,
        ]
        if codec == .h264 { compression[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel }
        let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: codec, AVVideoWidthKey: preset.width, AVVideoHeightKey: preset.height,
            AVVideoCompressionPropertiesKey: compression,
            AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                                        AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                                        AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
        ])
        vIn.expectsMediaDataInRealTime = false
        writer.add(vIn)

        // Audio (mixed with volumes and fades)
        let audioTracks = try await asset.loadTracks(withMediaType: .audio)
        var aOut: AVAssetReaderAudioMixOutput?
        var aIn: AVAssetWriterInput?
        if !audioTracks.isEmpty {
            let o = AVAssetReaderAudioMixOutput(audioTracks: audioTracks, audioSettings: [
                AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48_000, AVNumberOfChannelsKey: 2,
                AVLinearPCMBitDepthKey: 16, AVLinearPCMIsFloatKey: false, AVLinearPCMIsNonInterleaved: false])
            o.audioMix = built.audioMix
            reader.add(o)
            let i = AVAssetWriterInput(mediaType: .audio, outputSettings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48_000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
            writer.add(i)
            aOut = o; aIn = i
        }

        guard reader.startReading() else { throw reader.error ?? NSError(domain: "Chalchitra", code: 40) }
        guard writer.startWriting() else { throw writer.error ?? NSError(domain: "Chalchitra", code: 41) }
        writer.startSession(atSourceTime: .zero)

        let total = max(duration.seconds, 0.01)
        async let videoDone: Void = pump(output: vOut, input: vIn, queue: "export.video") { t in progress(min(t / total, 0.999)) }
        let audioOut = aOut, audioIn = aIn
        async let audioDone: Void = pumpIfPresent(output: audioOut, input: audioIn)
        _ = await (videoDone, audioDone)

        if reader.status == .failed { writer.cancelWriting(); throw reader.error ?? NSError(domain: "Chalchitra", code: 42) }
        await writer.finishWriting()
        if writer.status != .completed { throw writer.error ?? NSError(domain: "Chalchitra", code: 43) }
        progress(1)
    }

    private static func pump(output: AVAssetReaderOutput, input: AVAssetWriterInput, queue: String,
                             onTime: @escaping (Double) -> Void) async {
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            let q = DispatchQueue(label: queue)
            var finished = false
            input.requestMediaDataWhenReady(on: q) {
                while input.isReadyForMoreMediaData && !finished {
                    if let sb = output.copyNextSampleBuffer() {
                        onTime(sb.presentationTimeStamp.seconds)
                        input.append(sb)
                    } else {
                        finished = true
                        input.markAsFinished()
                        cont.resume()
                    }
                }
            }
        }
    }

    private static func pumpIfPresent(output: AVAssetReaderOutput?, input: AVAssetWriterInput?) async {
        guard let output, let input else { return }
        await pump(output: output, input: input, queue: "export.audio") { _ in }
    }

    /// Exports several platforms one after another into one folder.
    static func batch(_ project: Project, jobs: [Job], audioLevels: [UUID: AudioLevels],
                      progress: @escaping @Sendable (Int, Double) -> Void) async throws {
        for (i, job) in jobs.enumerated() {
            try await exportVideo(project, preset: job.preset, reframe: job.reframe, to: job.url, audioLevels: audioLevels) { p in
                progress(i, p)
            }
        }
    }

    static func folder(for project: Project) throws -> URL {
        let downloads = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let dir = downloads.appendingPathComponent("Chalchitra Exports", isDirectory: true)
            .appendingPathComponent(project.name.isEmpty ? "Untitled" : project.name, isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func fileName(_ project: Project, _ preset: PlatformPreset) -> String {
        "\(project.name)-\(preset.id).mp4".replacingOccurrences(of: "/", with: "-")
    }

    enum ImageFormat: String, CaseIterable { case png, jpg }

    static func exportFrame(_ project: Project, at time: Double, format: ImageFormat, preset: PlatformPreset?, reframe: ReframeMode,
                            to url: URL, audioLevels: [UUID: AudioLevels]) async throws {
        let spec = preset.map { p -> OutputSpec in let r = p.resolved(for: project); return OutputSpec(size: r.size, fps: r.fps, reframe: reframe) }
        let built = try await CompositionBuilder.build(project, audioLevels: audioLevels, output: spec)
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
