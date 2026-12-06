import AVFoundation

/// Procedurally generated sound effects (original, royalty-free). Written once to Caches as WAV.
enum SoundEffect: String, CaseIterable, Identifiable {
    case whoosh, pop, ding, click, riser, boom, swoosh, typing
    case cash, notify, shutter, sparkle, swipe, glitch, heartbeat, drumroll
    var id: String { rawValue }

    func url() throws -> URL {
        let dir = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("sfx-v2", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let url = dir.appendingPathComponent("\(rawValue).wav")
        if !FileManager.default.fileExists(atPath: url.path) { try render(to: url) }
        return url
    }

    private var length: Double {
        switch self {
        case .pop, .click: 0.15; case .ding: 1.2; case .riser: 2.5; case .boom: 1.5; case .typing: 1.5
        case .cash: 1.0; case .notify: 0.7; case .shutter: 0.35; case .sparkle: 1.2; case .swipe: 0.35; case .glitch: 0.5
        case .heartbeat: 1.6; case .drumroll: 2.0
        default: 0.6
        }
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
        case .cash:      // register drawer clunk, then two bright bells
            let clunk = noise * exp(-t * 60) * 0.5
            let b1 = t > 0.08 ? (sin(2 * .pi * 2093 * t) + 0.5 * sin(2 * .pi * 3136 * t)) * exp(-(t - 0.08) * 5) * 0.3 : 0
            let b2 = t > 0.2 ? sin(2 * .pi * 2637 * t) * exp(-(t - 0.2) * 5) * 0.25 : 0
            return clunk + b1 + b2
        case .notify:    // two-note chime
            let f = t < 0.15 ? 880.0 : 1318.5, k = t < 0.15 ? t : t - 0.15
            return sin(2 * .pi * f * t) * exp(-k * 7) * 0.4
        case .shutter:
            return noise * (exp(-t * 80) + (t > 0.12 ? exp(-(t - 0.12) * 90) : 0)) * 0.6
        case .sparkle:
            let notes = [2093.0, 2637, 3136, 4186]
            return notes.enumerated().reduce(0) { acc, n in
                let st = Double(n.offset) * 0.12
                return acc + (t > st ? sin(2 * .pi * n.element * t) * exp(-(t - st) * 6) * 0.12 : 0)
            }
        case .swipe:
            return noise * sin(.pi * p) * 0.4 * (0.5 + 0.5 * sin(2 * .pi * (2500 - 2000 * p) * t))
        case .glitch:
            let step = Int(t * 40)
            return (step % 3 == 0 ? noise : sin(2 * .pi * Double(200 + step * 97 % 900) * t)) * 0.35 * (1 - p)
        case .heartbeat:
            func thump(_ s: Double) -> Double { t > s ? sin(2 * .pi * 55 * (t - s)) * exp(-(t - s) * 18) : 0 }
            return (thump(0) + 0.7 * thump(0.22) + thump(0.8) + 0.7 * thump(1.02)) * 0.8
        case .drumroll:
            let k = t.truncatingRemainder(dividingBy: 0.045)
            return noise * exp(-k * 120) * (0.25 + 0.5 * p) + (t > 1.85 ? sin(2 * .pi * 80 * t) * exp(-(t - 1.85) * 8) : 0)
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
