import AVFoundation
import CoreImage

final class LayerInstruction: NSObject, AVVideoCompositionInstructionProtocol {
    let timeRange: CMTimeRange
    let enablePostProcessing = false
    let containsTweening = true
    let requiredSourceTrackIDs: [NSValue]?
    let passthroughTrackID = kCMPersistentTrackID_Invalid
    let renderer: FrameRenderer
    let trackMap: [UUID: CMPersistentTrackID]
    let orientations: [UUID: CGImagePropertyOrientation]

    init(timeRange: CMTimeRange, renderer: FrameRenderer, trackMap: [UUID: CMPersistentTrackID],
         orientations: [UUID: CGImagePropertyOrientation] = [:], extraTrackIDs: [CMPersistentTrackID]) {
        self.timeRange = timeRange
        self.renderer = renderer
        self.trackMap = trackMap
        self.orientations = orientations
        self.requiredSourceTrackIDs = (Array(trackMap.values) + extraTrackIDs).map { NSNumber(value: $0) }
    }
}

/// Custom AVFoundation compositor that hands every frame to `FrameRenderer`.
final class LayerCompositor: NSObject, AVVideoCompositing {
    private static let attrs: [String: Any] = [
        kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
        kCVPixelBufferMetalCompatibilityKey as String: true,
    ]
    var sourcePixelBufferAttributes: [String: Any]? { Self.attrs }
    var requiredPixelBufferAttributesForRenderContext: [String: Any] { Self.attrs }

    private let ciContext = CIContext(options: [.cacheIntermediates: false])
    private let queue = DispatchQueue(label: "compositor", qos: .userInteractive)

    func renderContextChanged(_ newRenderContext: AVVideoCompositionRenderContext) {}

    func startRequest(_ request: AVAsynchronousVideoCompositionRequest) {
        queue.async { [ciContext] in
            guard let instruction = request.videoCompositionInstruction as? LayerInstruction,
                  let out = request.renderContext.newPixelBuffer() else {
                request.finish(with: NSError(domain: "Chalchitra", code: 10)); return
            }
            var frames: [UUID: CIImage] = [:]
            for (clipID, trackID) in instruction.trackMap {
                if let pb = request.sourceFrame(byTrackID: trackID) {
                    var frame = CIImage(cvPixelBuffer: pb)
                    if let o = instruction.orientations[clipID], o != .up { frame = frame.oriented(o) }
                    frames[clipID] = frame
                }
            }
            let image = instruction.renderer.renderOutput(time: request.compositionTime.seconds, sources: frames)
            ciContext.render(image, to: out, bounds: instruction.renderer.outputRect,
                             colorSpace: CGColorSpace(name: CGColorSpace.sRGB))
            request.finish(withComposedVideoFrame: out)
        }
    }

    func cancelAllPendingVideoCompositionRequests() {}
}
