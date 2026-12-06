import AVFoundation
import Accelerate
import CoreImage

/// Precomputed spectrum per video frame for the music visualizer.
struct AudioLevels {
    static let bands = 32
    let fps: Double
    let frames: [[Float]]      // frames[frameIndex][band] in 0...1

    func bands(at time: Double) -> [Float] {
        guard !frames.isEmpty else { return Array(repeating: 0, count: Self.bands) }
        let i = min(max(Int(time * fps), 0), frames.count - 1)
        return frames[i]
    }

    static func analyze(url: URL, fps: Double = 30) async throws -> AudioLevels {
        let asset = AVURLAsset(url: url)
        guard let track = try await asset.loadTracks(withMediaType: .audio).first else { return AudioLevels(fps: fps, frames: []) }
        let sampleRate = 44_100.0
        let reader = try AVAssetReader(asset: asset)
        let output = AVAssetReaderTrackOutput(track: track, outputSettings: [
            AVFormatIDKey: kAudioFormatLinearPCM, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true,
            AVLinearPCMIsNonInterleaved: false, AVNumberOfChannelsKey: 1, AVSampleRateKey: sampleRate])
        reader.add(output)
        reader.startReading()
        var samples: [Float] = []
        while let buf = output.copyNextSampleBuffer(), let block = CMSampleBufferGetDataBuffer(buf) {
            let len = CMBlockBufferGetDataLength(block)
            var chunk = [Float](repeating: 0, count: len / 4)
            _ = chunk.withUnsafeMutableBytes { CMBlockBufferCopyDataBytes(block, atOffset: 0, dataLength: len, destination: $0.baseAddress!) }
            samples.append(contentsOf: chunk)
        }

        let n = 2048
        let hop = Int(sampleRate / fps)
        guard samples.count > n, let dft = try? vDSP.DiscreteFourierTransform(
            previous: nil, count: n, direction: .forward, transformType: .complexComplex, ofType: Float.self) else {
            return AudioLevels(fps: fps, frames: [])
        }
        let window = vDSP.window(ofType: Float.self, usingSequence: .hanningDenormalized, count: n, isHalfWindow: false)
        let zeros = [Float](repeating: 0, count: n)
        var frames: [[Float]] = []
        var peak: Float = 1e-6
        var start = 0
        while start + n <= samples.count {
            let slice = vDSP.multiply(Array(samples[start..<start + n]), window)
            let (re, im) = dft.transform(real: slice, imaginary: zeros)
            let half = n / 2
            var mags = [Float](repeating: 0, count: half)
            for k in 0..<half { let r: Float = re[k], i: Float = im[k]; mags[k] = (r * r + i * i).squareRoot() }
            // log-spaced bands from ~40 Hz to ~16 kHz
            var bandsOut = [Float](repeating: 0, count: bands)
            for b in 0..<bands {
                let lo = 40 * pow(400, Float(b) / Float(bands)), hi = 40 * pow(400, Float(b + 1) / Float(bands))
                let kLo = max(Int(lo / Float(sampleRate) * Float(n)), 1), kHi = min(max(Int(hi / Float(sampleRate) * Float(n)), kLo + 1), half)
                bandsOut[b] = log10(1 + vDSP.mean(mags[kLo..<kHi]))
            }
            peak = max(peak, bandsOut.max() ?? 0)
            frames.append(bandsOut)
            start += hop
        }
        return AudioLevels(fps: fps, frames: frames.map { $0.map { min($0 / peak, 1) } })
    }
}

enum VisualizerRenderer {
    static func image(_ v: VisualizerLayer, levels: AudioLevels?, time: Double, canvas: CGSize) -> CIImage {
        let values = levels?.bands(at: time) ?? []
        guard !values.isEmpty,
              let ctx = CGContext(data: nil, width: Int(canvas.width), height: Int(canvas.height), bitsPerComponent: 8,
                                  bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                                  bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else { return .empty() }
        ctx.setFillColor(v.color.cgColor)
        ctx.setStrokeColor(v.color.cgColor)
        let n = values.count
        switch v.style {
        case .bars:
            let totalW = canvas.width * 0.8, gap = 6.0
            let w = (totalW - gap * Double(n - 1)) / Double(n)
            for (i, val) in values.enumerated() {
                let h = max(Double(val) * canvas.height * 0.35, 6)
                let x = (canvas.width - totalW) / 2 + Double(i) * (w + gap)
                ctx.addPath(CGPath(roundedRect: CGRect(x: x, y: canvas.height * 0.12, width: w, height: h),
                                   cornerWidth: w / 3, cornerHeight: w / 3, transform: nil))
            }
            ctx.fillPath()
        case .wave:
            ctx.setLineWidth(6)
            let midY = canvas.height * 0.2
            ctx.move(to: CGPoint(x: canvas.width * 0.05, y: midY))
            for (i, val) in values.enumerated() {
                let x = canvas.width * (0.05 + 0.9 * Double(i) / Double(n - 1))
                let y = midY + Double(val) * canvas.height * 0.15 * (i.isMultiple(of: 2) ? 1 : -1)
                ctx.addLine(to: CGPoint(x: x, y: y))
            }
            ctx.strokePath()
        case .circle:
            let c = CGPoint(x: canvas.width / 2, y: canvas.height / 2)
            let r = min(canvas.width, canvas.height) * 0.22
            ctx.setLineWidth(8); ctx.setLineCap(.round)
            for (i, val) in (values + values.reversed()).enumerated() {
                let a = Double(i) / Double(n * 2) * 2 * .pi
                let len = 10 + Double(val) * r * 0.8
                ctx.move(to: CGPoint(x: c.x + cos(a) * r, y: c.y + sin(a) * r))
                ctx.addLine(to: CGPoint(x: c.x + cos(a) * (r + len), y: c.y + sin(a) * (r + len)))
            }
            ctx.strokePath()
        }
        return ctx.makeImage().map { CIImage(cgImage: $0) } ?? .empty()
    }
}
