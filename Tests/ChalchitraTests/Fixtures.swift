import AppKit
import AVFoundation
import CoreImage
import Foundation
@testable import Chalchitra

/// Synthetic media for tests: tones, images, videos with numbered frames, and frame snapshots.
enum Fixtures {
    static let runID = UUID().uuidString.prefix(8)

    static func folder(_ name: String) throws -> URL {
        let dir = FileManager.default.temporaryDirectory
            .appendingPathComponent("chalchitra-tests/\(runID)/\(name)", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }

    /// Where rendered frames go. Set CHALCHITRA_SNAPSHOTS to keep them somewhere you can look at.
    static func snapshotFolder() throws -> URL {
        if let p = ProcessInfo.processInfo.environment["CHALCHITRA_SNAPSHOTS"] {
            let u = URL(fileURLWithPath: p, isDirectory: true)
            try FileManager.default.createDirectory(at: u, withIntermediateDirectories: true)
            return u
        }
        return try folder("snapshots")
    }

    private static let context = CIContext()

    static func cgImage(_ image: CIImage, size: CGSize) -> CGImage? {
        context.createCGImage(image, from: CGRect(origin: .zero, size: size))
    }

    @discardableResult
    static func snapshot(_ image: CIImage, size: CGSize, name: String) throws -> CGImage {
        guard let cg = cgImage(image, size: size) else { throw NSError(domain: "test", code: 1) }
        let url = try snapshotFolder().appendingPathComponent("\(name).png")
        let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(dest, cg, nil)
        CGImageDestinationFinalize(dest)
        return cg
    }

    /// RGBA (0...255) at a point, origin top-left.
    static func pixel(_ cg: CGImage, x: Int, y: Int) -> (r: Int, g: Int, b: Int, a: Int) {
        var px = [UInt8](repeating: 0, count: 4)
        let ctx = CGContext(data: &px, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.draw(cg, in: CGRect(x: -x, y: -(cg.height - 1 - y), width: cg.width, height: cg.height))
        return (Int(px[0]), Int(px[1]), Int(px[2]), Int(px[3]))
    }

    /// Fraction of pixels in a region (origin top-left) that differ from `color` by more than `tolerance`.
    static func fractionDifferent(_ cg: CGImage, in rect: CGRect, from color: (Int, Int, Int), tolerance: Int = 40) -> Double {
        var hits = 0, total = 0
        let step = max(Int(min(rect.width, rect.height) / 40), 1)
        for y in stride(from: Int(rect.minY), to: Int(rect.maxY), by: step) {
            for x in stride(from: Int(rect.minX), to: Int(rect.maxX), by: step) {
                let p = pixel(cg, x: x, y: y)
                total += 1
                if abs(p.r - color.0) + abs(p.g - color.1) + abs(p.b - color.2) > tolerance { hits += 1 }
            }
        }
        return total == 0 ? 0 : Double(hits) / Double(total)
    }

    /// A PNG filled with `color`, optionally with a filled square of `square` in the middle.
    static func image(_ name: String, size: CGSize, color: RGBA, square: RGBA? = nil, label: String? = nil) throws -> URL {
        let ctx = CGContext(data: nil, width: Int(size.width), height: Int(size.height), bitsPerComponent: 8, bytesPerRow: 0,
                            space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
        ctx.setFillColor(color.cgColor); ctx.fill(CGRect(origin: .zero, size: size))
        if let square {
            ctx.setFillColor(square.cgColor)
            ctx.fill(CGRect(x: size.width * 0.35, y: size.height * 0.35, width: size.width * 0.3, height: size.height * 0.3))
        }
        if let label {
            NSGraphicsContext.saveGraphicsState()
            NSGraphicsContext.current = NSGraphicsContext(cgContext: ctx, flipped: false)
            NSAttributedString(string: label, attributes: [.font: NSFont.boldSystemFont(ofSize: size.height * 0.3),
                                                           .foregroundColor: NSColor.white])
                .draw(at: CGPoint(x: size.width * 0.1, y: size.height * 0.1))
            NSGraphicsContext.restoreGraphicsState()
        }
        let url = try folder("media").appendingPathComponent("\(name).png")
        let dest = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(dest, ctx.makeImage()!, nil)
        CGImageDestinationFinalize(dest)
        return url
    }

    /// A mono 44.1 kHz WAV of tones that change every half second, with a beat in the volume.
    static func music(seconds: Double) throws -> URL {
        let rate = 44_100.0
        let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
        let url = try folder("media").appendingPathComponent("music.wav")
        let file = try AVAudioFile(forWriting: url, settings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: rate,
                                                               AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 16,
                                                               AVLinearPCMIsFloatKey: false])
        let frames = AVAudioFrameCount(seconds * rate)
        let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)!
        buf.frameLength = frames
        let notes: [Double] = [110, 220, 440, 880, 1760, 330, 660, 1320]
        for i in 0..<Int(frames) {
            let t = Double(i) / rate
            let f = notes[Int(t * 2) % notes.count]
            let beat = 0.35 + 0.65 * abs(sin(t * .pi * 2))
            buf.floatChannelData![0][i] = Float(0.5 * beat * (sin(2 * .pi * f * t) + 0.3 * sin(2 * .pi * 60 * t)))
        }
        try file.write(from: buf)
        return url
    }

    /// An H.264 movie whose frame i is filled with a gray level of (i % 30) * 8, so the source frame
    /// shown at any moment can be read back from a pixel. Optional green background with a red square.
    static func numberedVideo(_ name: String, seconds: Double, fps: Int = 30, size: CGSize = CGSize(width: 320, height: 240),
                              greenScreen: Bool = false, portraitPhone: Bool = false) async throws -> URL {
        let url = try folder("media").appendingPathComponent("\(name).mov")
        try? FileManager.default.removeItem(at: url)
        let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
        let input = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: Int(size.width), AVVideoHeightKey: Int(size.height)])
        let adaptor = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: input, sourcePixelBufferAttributes: [
            kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
            kCVPixelBufferWidthKey as String: Int(size.width), kCVPixelBufferHeightKey as String: Int(size.height)])
        if portraitPhone { input.transform = CGAffineTransform(rotationAngle: .pi / 2) }   // like an iPhone held upright
        writer.add(input)
        writer.startWriting()
        writer.startSession(atSourceTime: .zero)
        for i in 0..<Int(seconds * Double(fps)) {
            var pb: CVPixelBuffer?
            CVPixelBufferCreate(nil, Int(size.width), Int(size.height), kCVPixelFormatType_32BGRA, nil, &pb)
            guard let pb else { continue }
            CVPixelBufferLockBaseAddress(pb, [])
            let base = CVPixelBufferGetBaseAddress(pb)!.assumingMemoryBound(to: UInt8.self)
            let row = CVPixelBufferGetBytesPerRow(pb)
            let gray = UInt8((i % 30) * 8)
            for y in 0..<Int(size.height) {
                for x in 0..<Int(size.width) {
                    let o = y * row + x * 4
                    let inSquare = x > Int(size.width * 0.35) && x < Int(size.width * 0.65) && y > Int(size.height * 0.35) && y < Int(size.height * 0.65)
                    if greenScreen {
                        (base[o], base[o + 1], base[o + 2]) = inSquare ? (0, 0, 230) : (0, 220, 0)   // BGR
                    } else {
                        (base[o], base[o + 1], base[o + 2]) = (gray, gray, gray)
                    }
                    base[o + 3] = 255
                }
            }
            CVPixelBufferUnlockBaseAddress(pb, [])
            while !input.isReadyForMoreMediaData { try await Task.sleep(nanoseconds: 1_000_000) }
            adaptor.append(pb, withPresentationTime: CMTime(value: CMTimeValue(i), timescale: CMTimeScale(fps)))
        }
        input.markAsFinished()
        await writer.finishWriting()
        return url
    }

    /// Grabs one frame of an exported file.
    static func frame(of url: URL, at seconds: Double) async throws -> CGImage {
        let gen = AVAssetImageGenerator(asset: AVURLAsset(url: url))
        gen.requestedTimeToleranceBefore = .zero
        gen.requestedTimeToleranceAfter = .zero
        return try await gen.image(at: CMTime(seconds: seconds, preferredTimescale: 600)).image
    }

    /// A built-in English voice (and a Bangla one if the Mac has it).
    static func voice(language prefix: String) -> VoiceOption? {
        AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix(prefix) }
            .sorted { $0.quality.rawValue > $1.quality.rawValue }
            .first.map { VoiceOption(id: $0.identifier, name: $0.name, languageCode: $0.language) }
    }
}
