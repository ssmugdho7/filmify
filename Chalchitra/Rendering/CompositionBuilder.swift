import AVFoundation

struct BuiltComposition {
    let composition: AVMutableComposition
    let videoComposition: AVMutableVideoComposition
    let audioMix: AVMutableAudioMix
    let renderer: FrameRenderer

    func playerItem() -> AVPlayerItem {
        let item = AVPlayerItem(asset: composition)
        item.videoComposition = videoComposition
        item.audioMix = audioMix
        return item
    }
}

/// Turns a `Project` into an AVFoundation composition. Every media clip gets its own composition
/// track so clips can overlap on different layers; drawing is done by `LayerCompositor`.
enum CompositionBuilder {
    static func build(_ project: Project, audioLevels: [UUID: AudioLevels] = [:], output: OutputSpec? = nil) async throws -> BuiltComposition {
        let comp = AVMutableComposition()
        let duration = CMTime(seconds: project.duration, preferredTimescale: 600)
        let mediaByID = Dictionary(uniqueKeysWithValues: project.media.map { ($0.id, $0) })
        var trackMap: [UUID: CMPersistentTrackID] = [:]
        var orientations: [UUID: CGImagePropertyOrientation] = [:]
        var audioParams: [AVMutableAudioMixInputParameters] = []

        // Background "carrier" track so the compositor runs even when there is no video media.
        let blank = try await BlankVideo.asset()
        var extraIDs: [CMPersistentTrackID] = []
        if let src = try await blank.loadTracks(withMediaType: .video).first,
           let carrier = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) {
            let srcDur = try await blank.load(.duration)
            var t = CMTime.zero
            while t < duration {
                let len = min(srcDur, duration - t)
                try carrier.insertTimeRange(CMTimeRange(start: .zero, duration: len), of: src, at: t)
                t = t + len
            }
            extraIDs.append(carrier.trackID)
        }

        // Speech on "Voice" tracks; music on other audio tracks ducks under it when project.duckLevel is set.
        let voice = project.tracks.filter { $0.kind == .audio && $0.name == "Voice" && !$0.isMuted }
            .flatMap(\.clips).filter { $0.volume > 0 }.map { $0.start...$0.end }

        for track in project.tracks where track.kind != .caption {
            for clip in track.clips {
                guard case .media(let mid) = clip.content, let item = mediaByID[mid], item.kind != .image else { continue }
                let asset = AVURLAsset(url: item.url)
                let at = CMTime(seconds: clip.start, preferredTimescale: 600)
                let srcRange = CMTimeRange(start: CMTime(seconds: clip.sourceIn, preferredTimescale: 60_000),
                                           duration: CMTime(seconds: clip.sourceSpan, preferredTimescale: 60_000))

                if track.kind == .visual, item.kind == .video,
                   let v = try await asset.loadTracks(withMediaType: .video).first,
                   let ct = comp.addMutableTrack(withMediaType: .video, preferredTrackID: kCMPersistentTrackID_Invalid) {
                    try insert(srcRange, of: v, into: ct, at: at, clip: clip)
                    let transform = try await v.load(.preferredTransform)
                    ct.preferredTransform = transform
                    trackMap[clip.id] = ct.trackID
                    orientations[clip.id] = CGImagePropertyOrientation(videoTransform: transform)
                }
                if !track.isMuted, let a = try await asset.loadTracks(withMediaType: .audio).first,
                   let ct = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) {
                    try insert(srcRange, of: a, into: ct, at: at, clip: clip)
                    let p = AVMutableAudioMixInputParameters(track: ct)
                    let isMusic = track.name != "Voice"
                    let pts = AudioEnvelope.points(for: clip, voice: isMusic ? voice : [], duckLevel: isMusic ? project.duckLevel : nil)
                    p.setVolume(pts.first?.gain ?? clip.volume, at: .zero)
                    for (a, b) in zip(pts, pts.dropFirst()) where b.time > a.time {
                        p.setVolumeRamp(fromStartVolume: a.gain, toEndVolume: b.gain,
                                        timeRange: CMTimeRange(start: CMTime(seconds: a.time, preferredTimescale: 600),
                                                               end: CMTime(seconds: b.time, preferredTimescale: 600)))
                    }
                    audioParams.append(p)
                }
            }
        }

        // Retimed tracks can overshoot the project end by a rounding error; the video composition must cover
        // every track exactly, so trim anything past the end.
        for t in comp.tracks where t.timeRange.end > duration {
            t.removeTimeRange(CMTimeRange(start: duration, end: t.timeRange.end))
        }

        let renderer = FrameRenderer(project: project, output: output)
        renderer.audioLevels = audioLevels
        let vc = AVMutableVideoComposition()
        vc.customVideoCompositorClass = LayerCompositor.self
        vc.renderSize = renderer.output.size
        vc.frameDuration = CMTime(value: 1, timescale: CMTimeScale(renderer.output.fps))
        vc.instructions = [LayerInstruction(timeRange: CMTimeRange(start: .zero, duration: duration),
                                            renderer: renderer, trackMap: trackMap,
                                            orientations: orientations, extraTrackIDs: extraIDs)]
        let mix = AVMutableAudioMix()
        mix.inputParameters = audioParams
        return BuiltComposition(composition: comp, videoComposition: vc, audioMix: mix, renderer: renderer)
    }
}

extension CompositionBuilder {
    /// Inserts a clip's source and retimes it: one scale for a constant speed, or one per slice for a speed ramp.
    static func insert(_ src: CMTimeRange, of track: AVAssetTrack, into ct: AVMutableCompositionTrack,
                       at: CMTime, clip: Clip) throws {
        try ct.insertTimeRange(src, of: track, at: at)
        func t(_ s: Double) -> CMTime { CMTime(seconds: s, preferredTimescale: 60_000) }
        if clip.hasSpeedRamp, let ramp = clip.speedRamp {
            // Last slice first, so the positions of the earlier (still unscaled) slices stay valid.
            for s in SpeedRamp.slices(ramp, sourceSpan: clip.sourceSpan).reversed() {
                ct.scaleTimeRange(CMTimeRange(start: at + t(s.sourceStart), duration: t(s.sourceLength)), toDuration: t(s.outputLength))
            }
        } else if clip.speed != 1 {
            ct.scaleTimeRange(CMTimeRange(start: at, duration: src.duration), toDuration: t(clip.duration))
        }
    }
}

/// A tiny black H.264 clip generated once and cached in Application Support.
enum BlankVideo {
    static func asset() async throws -> AVURLAsset {
        let dir = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
        let url = dir.appendingPathComponent("chalchitra-blank-v1.mov")
        if FileManager.default.fileExists(atPath: url.path) { return AVURLAsset(url: url) }
        // Write to a private file and move it into place, so two exports starting together never read a half-written file.
        let tmp = dir.appendingPathComponent("chalchitra-blank-\(UUID().uuidString).mov")
        let writer = try AVAssetWriter(outputURL: tmp, fileType: .mov)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: 64, AVVideoHeightKey: 64])
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA, kCVPixelBufferWidthKey as String: 64,
            kCVPixelBufferHeightKey as String: 64])
        writer.add(input)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)
        var pb: CVPixelBuffer?
        CVPixelBufferCreate(nil, 64, 64, kCVPixelFormatType_32BGRA, nil, &pb)
        if let pb {
            CVPixelBufferLockBaseAddress(pb, [])
            memset(CVPixelBufferGetBaseAddress(pb), 0, CVPixelBufferGetDataSize(pb))
            CVPixelBufferUnlockBaseAddress(pb, [])
            for i in 0..<30 {
                while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 1_000_000) }
                adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: 30))
            }
        }
        input.markAsFinished()
        await writer.finishWriting()
        guard writer.status == .completed else { throw writer.error ?? CocoaError(.fileWriteUnknown) }
        do { _ = try FileManager.default.replaceItemAt(url, withItemAt: tmp) }
        catch { try? FileManager.default.removeItem(at: tmp); if !FileManager.default.fileExists(atPath: url.path) { throw error } }
        return AVURLAsset(url: url)
    }
}

extension CGImagePropertyOrientation {
    /// Phone videos are stored sideways with a rotation in `preferredTransform`; the custom compositor
    /// receives the raw (unrotated) frames, so the rotation has to be applied when drawing.
    init(videoTransform t: CGAffineTransform) {
        switch (t.a.rounded(), t.b.rounded(), t.c.rounded(), t.d.rounded()) {
        case (0, 1, -1, 0): self = .right          // portrait (rotated 90° clockwise)
        case (0, -1, 1, 0): self = .left           // portrait upside down
        case (-1, 0, 0, -1): self = .down          // landscape, rotated 180°
        case (-1, 0, 0, 1): self = .upMirrored
        default: self = .up
        }
    }
}
