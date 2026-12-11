import Foundation
import CoreImage
import CoreImage.CIFilterBuiltins
import AppKit

/// Draws one frame of a project with Core Image. Shared by preview, export and PNG/JPG frame export.
final class FrameRenderer {
    let project: Project
    let canvasSize: CGSize
    private let mediaByID: [UUID: MediaItem]
    private var stillCache: [UUID: CIImage] = [:]
    private var textCache: [String: CIImage] = [:]
    private let lock = NSLock()
    var audioLevels: [UUID: AudioLevels] = [:]

    /// Final frame size and how the project canvas is fitted into it.
    let output: OutputSpec

    init(project: Project, output: OutputSpec? = nil) {
        self.project = project
        self.canvasSize = project.canvasSize
        self.output = output ?? OutputSpec(size: project.canvasSize, fps: project.fps)
        self.mediaByID = Dictionary(uniqueKeysWithValues: project.media.map { ($0.id, $0) })
    }

    var canvasRect: CGRect { CGRect(origin: .zero, size: canvasSize) }
    var outputRect: CGRect { CGRect(origin: .zero, size: output.size) }

    /// Renders the frame in project space, then reframes it into the output size.
    func renderOutput(time: Double, sources: [UUID: CIImage]) -> CIImage {
        let frame = render(time: time, sources: sources)
        return Reframer.reframe(frame, from: canvasSize, to: output.size, mode: output.reframe)
    }

    /// - Parameters:
    ///   - time: timeline time in seconds
    ///   - sources: decoded video frames keyed by clip id
    func render(time: Double, sources: [UUID: CIImage]) -> CIImage {
        lock.lock(); defer { lock.unlock() }
        var output = CIImage(color: CIColor(cgColor: project.background.cgColor)).cropped(to: canvasRect)
        for clip in Self.stackedClips(project, at: time) {
            guard let layer = image(for: clip, localTime: time - clip.start, sources: sources) else { continue }
            output = layer.composited(over: output)
        }
        if let caption = captionImage(at: time) { output = caption.composited(over: output) }
        return output.cropped(to: canvasRect)
    }

    /// Visual clips on screen at `time`, bottom first: by `z`, then track order, then timeline order.
    static func stackedClips(_ project: Project, at time: Double) -> [Clip] {
        var items: [(clip: Clip, key: (Int, Int, Int))] = []
        for (ti, track) in project.tracks.enumerated() where track.kind == .visual && !track.isHidden {
            for (ci, clip) in track.clips.enumerated() where time >= clip.start && time < clip.end {
                items.append((clip, (clip.z ?? 0, ti, ci)))
            }
        }
        return items.sorted { $0.key < $1.key }.map(\.clip)
    }

    // MARK: - Layers

    private func image(for clip: Clip, localTime t: Double, sources: [UUID: CIImage]) -> CIImage? {
        var img: CIImage?
        var fitToCanvas = true
        switch clip.content {
        case .media(let id):
            if var frame = sources[clip.id] {
                if let fx = clip.cursorFX, let track = mediaByID[id]?.cursor {
                    frame = CursorFXRenderer.apply(fx, track: track, to: frame, localTime: clip.sourceTime(atLocal: t))
                }
                img = frame
            }
            else if let item = mediaByID[id], item.kind == .image { img = still(item) }
        case .text(let text):
            img = textImage(text, localTime: t, clipDuration: clip.duration); fitToCanvas = false
        case .gradient(let g):
            img = GradientRenderer.image(g, time: clip.start + t, canvas: canvasSize); fitToCanvas = false
        case .shape(let shape):
            img = ShapeRenderer.image(shape); fitToCanvas = false
        case .solid(let c):
            img = CIImage(color: CIColor(cgColor: c.cgColor)).cropped(to: canvasRect); fitToCanvas = false
        case .carousel(let c):
            img = CarouselRenderer.image(c, time: t, canvas: canvasSize, images: c.imageIDs.compactMap { mediaByID[$0] }.map(still))
            fitToCanvas = false
        case .visualizer(let v):
            img = VisualizerRenderer.image(v, levels: audioLevels[v.audioID], time: clip.sourceIn + t, canvas: canvasSize)
            fitToCanvas = false
        case .logo(let l):
            // Logos place themselves in a corner; the clip transform and transitions don't apply.
            guard let item = mediaByID[l.mediaID] else { return nil }
            return LogoRenderer.image(l, source: still(item), localTime: t, clipDuration: clip.duration, canvas: canvasSize)
        }
        guard var image = img else { return nil }
        if let key = clip.chromaKey { image = ChromaKeyFilter.apply(key, to: image) }
        if !clip.color.isIdentity { image = ColorFilter.apply(clip.color, to: image) }
        if fitToCanvas { image = aspectFit(image) }
        image = TransitionRenderer.apply(clip.transitionIn, to: image, progress: t / max(clip.transitionLength, 0.05), canvas: canvasSize)
        return place(image, transform: clip.transform(atLocal: t))
    }

    private func aspectFit(_ image: CIImage) -> CIImage {
        let e = image.extent
        guard e.width > 0, e.height > 0 else { return image }
        let s = min(canvasSize.width / e.width, canvasSize.height / e.height)
        return image.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY).scaledBy(x: s, y: s))
    }

    /// Centers the image at the normalized position, then scales/rotates around its center.
    private func place(_ image: CIImage, transform tr: Transform) -> CIImage {
        let e = image.extent
        var m = CGAffineTransform(translationX: -e.midX, y: -e.midY)
        m = m.concatenating(CGAffineTransform(scaleX: tr.scale * (tr.stretchX ?? 1), y: tr.scale * (tr.stretchY ?? 1)))
        m = m.concatenating(CGAffineTransform(rotationAngle: tr.rotation))
        m = m.concatenating(CGAffineTransform(translationX: tr.x * canvasSize.width, y: (1 - tr.y) * canvasSize.height))
        var out = image.transformed(by: m)
        if tr.opacity < 1 {
            out = out.applyingFilter("CIColorMatrix", parameters: [
                "inputAVector": CIVector(x: 0, y: 0, z: 0, w: tr.opacity)])
        }
        return out
    }

    private func still(_ item: MediaItem) -> CIImage {
        if let c = stillCache[item.id] { return c }
        let img = CIImage(contentsOf: item.url, options: [.applyOrientationProperty: true]) ?? CIImage.empty()
        stillCache[item.id] = img
        return img
    }

    private func textImage(_ text: TextLayer, localTime t: Double, clipDuration: Double) -> CIImage {
        let visible = TextAnimator.visibleText(text, localTime: t)
        let wrapWidth = canvasSize.width * (text.wrap ?? 0.9)
        let key = "\(text.hashValue)|\(visible)|\(wrapWidth)"
        let base: CIImage
        if let c = textCache[key] { base = c } else {
            base = TextRasterizer.image(visible, font: text.fontName, size: text.fontSize, color: text.color,
                                        stroke: text.stroke, strokeWidth: text.strokeWidth, box: text.background,
                                        maxWidth: wrapWidth)
            textCache[key] = base
        }
        return TextAnimator.animate(base, animation: text.animation, localTime: t)
    }

    // MARK: - Captions

    private func captionImage(at time: Double) -> CIImage? {
        guard let track = project.tracks.first(where: { $0.kind == .caption }), !track.isHidden,
              let cue = project.captions.first(where: { time >= $0.start && time < $0.end + 0.15 }) else { return nil }
        let style = CaptionStyle.style(project.captionStyle)
        let scale = min(canvasSize.width, canvasSize.height) / 1080
        let img = CaptionRasterizer.image(cue: cue, time: time, style: style, scale: scale,
                                          maxWidth: canvasSize.width * 0.86)
        let e = img.extent
        let x = (canvasSize.width - e.width) / 2
        let y = (1 - style.verticalPosition) * canvasSize.height - e.height / 2
        return img.transformed(by: CGAffineTransform(translationX: x - e.minX, y: y - e.minY))
    }
}
