import AVFoundation

/// Procedurally generated sound effects (original, royalty-free). Written once to Caches as WAV.
enum SoundEffect: String, CaseIterable, Identifiable {
    case whoosh, pop, ding, click, riser, boom, swoosh, typing
    var id: String { rawValue }

    func url() throws -> URL {
        let dir = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("sfx-v1", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(rawValue).wav")
        if !FileManager.default.fileExists(atPath: url.path) { try render(to: url) }
        return url
    }

    private var length: Double {
        switch self { case .pop, .click: 0.15; case .ding: 1.2; case .riser: 2.5; case .boom: 1.5; case .typing: 1.5; default: 0.6 }
    }

    private func sample(_ t: Double, _ noise: Double) -> Double {
        let L = length, p = t / L
        switch self {
        case .whoosh, .swoosh:
            let env = sin(.pi * p)
            return noise * env * (self == .whoosh ? 0.5 : 0.35) * (0.5 + 0.5 * sin(2 * .pi * (200 + 1800 * p) * t))
        case .pop:
            return sin(2 * .pi * (600 - 400 * p) * t) * exp(-t * 40) * 0.8
        case .ding:
            return (sin(2 * .pi * 1318.5 * t) + 0.4 * sin(2 * .pi * 2637 * t)) * exp(-t * 4) * 0.4
        case .click:
            return noise * exp(-t * 300) * 0.9
        case .riser:
            return (sin(2 * .pi * (150 + 900 * p * p) * t) * 0.3 + noise * 0.15 * p) * p
        case .boom:
            return sin(2 * .pi * (70 - 30 * p) * t) * exp(-t * 3) * 0.9 + noise * exp(-t * 20) * 0.3
        case .typing:
            let k = t.truncatingRemainder(dividingBy: 0.12)
            return noise * exp(-k * 250) * 0.6
        }
    }

    private func render(to url: URL) throws {
        let sr = 44_100.0
        let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 1)!
        let frames = AVAudioFrameCount(length * sr)
        let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frames)!
        buf.frameLength = frames
        let ch = buf.floatChannelData![0]
        for i in 0..<Int(frames) { ch[i] = Float(sample(Double(i) / sr, Double.random(in: -1...1))) }
        let file = try AVAudioFile(forWriting: url, settings: format.settings)
        try file.write(from: buf)
    }
}
