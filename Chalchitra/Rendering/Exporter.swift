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
        let audioOut = aOut, audioIn = aIn
        let pumps = PumpGroup()
        await withTaskCancellationHandler {
            async let videoDone: Void = pump(output: vOut, input: vIn, queue: "export.video", group: pumps) { t in progress(min(t / total, 0.999)) }
            async let audioDone: Void = pumpIfPresent(output: audioOut, input: audioIn, group: pumps)
            _ = await (videoDone, audioDone)
        } onCancel: {
            reader.cancelReading()   // makes copyNextSampleBuffer return nil
            pumps.abortAll()
        }

        if Task.isCancelled {
            writer.cancelWriting()
            removePartial(url)
            throw CancellationError()
        }
        if reader.status == .failed || writer.status == .failed {
            let err = writer.error ?? reader.error
            writer.cancelWriting()
            removePartial(url)
            throw err ?? NSError(domain: "Chalchitra", code: 42)
        }
        await writer.finishWriting()
        if writer.status != .completed {
            removePartial(url)
            throw writer.error ?? NSError(domain: "Chalchitra", code: 43)
        }
        progress(1)
    }

    /// Deletes a failed export and the temporary "<name>.sb-…" files AVAssetWriter leaves beside it.
    private static func removePartial(_ url: URL) {
        let fm = FileManager.default
        try? fm.removeItem(at: url)
        let dir = url.deletingLastPathComponent(), prefix = url.lastPathComponent + ".sb-"
        for name in (try? fm.contentsOfDirectory(atPath: dir.path)) ?? [] where name.hasPrefix(prefix) {
            try? fm.removeItem(at: dir.appendingPathComponent(name))
        }
    }

    /// Moves samples from reader to writer. Finishes when the reader runs dry, when the export is cancelled,
    /// or when the writer refuses a sample (e.g. disk full). A failure also releases the other pump, whose
    /// writer input may never ask for more data again, so an export can never hang.
    private static func pump(output: AVAssetReaderOutput, input: AVAssetWriterInput, queue: String, group: PumpGroup,
                             onTime: @escaping (Double) -> Void) async {
        await withCheckedContinuation { (cont: CheckedContinuation<Void, Never>) in
            let id = group.add(cont)
            let q = DispatchQueue(label: queue)
            var finished = false
            input.requestMediaDataWhenReady(on: q) {
                while input.isReadyForMoreMediaData && !finished {
                    if group.aborted { finished = true; group.finish(id); return }
                    guard let sb = output.copyNextSampleBuffer() else {
                        finished = true
                        input.markAsFinished()
                        group.finish(id)
                        return
                    }
                    if input.append(sb) {
                        onTime(sb.presentationTimeStamp.seconds)
                    } else {
                        finished = true
                        group.abortAll()
                    }
                }
            }
        }
    }

    private static func pumpIfPresent(output: AVAssetReaderOutput?, input: AVAssetWriterInput?, group: PumpGroup) async {
        guard let output, let input else { return }
        await pump(output: output, input: input, queue: "export.audio", group: group) { _ in }
    }

    /// Resumes each pump's continuation exactly once, either when it finishes or when the export is aborted.
    final class PumpGroup: @unchecked Sendable {
        private let lock = NSLock()
        private var waiting: [Int: CheckedContinuation<Void, Never>] = [:]
        private var next = 0
        private var _aborted = false

        var aborted: Bool { lock.withLock { _aborted } }

        func add(_ c: CheckedContinuation<Void, Never>) -> Int {
            lock.lock()
            let id = next; next += 1
            if _aborted { lock.unlock(); c.resume(); return id }
            waiting[id] = c
            lock.unlock()
            return id
        }

        func finish(_ id: Int) {
            let c = lock.withLock { waiting.removeValue(forKey: id) }
            c?.resume()
        }

        func abortAll() {
            let all = lock.withLock { () -> [CheckedContinuation<Void, Never>] in
                _aborted = true
                defer { waiting.removeAll() }
                return Array(waiting.values)
            }
            all.forEach { $0.resume() }
        }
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
            .appendingPathComponent(safeName(project.name), isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    static func fileName(_ project: Project, _ preset: PlatformPreset) -> String {
        "\(safeName(project.name))-\(preset.id).mp4"
    }

    /// Removes characters Finder, FAT/exFAT drives and upload sites trip over.
    static func safeName(_ s: String) -> String {
        let bad = CharacterSet(charactersIn: "/\\:*?\"<>|").union(.newlines).union(.controlCharacters)
        let cleaned = s.components(separatedBy: bad).joined(separator: "-").trimmingCharacters(in: .whitespaces)
        return cleaned.isEmpty ? "Untitled" : String(cleaned.prefix(80))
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
