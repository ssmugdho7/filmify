import AVFoundation

/// Original background music made in code, so every ad has a royalty-free bed. Four moods, any length,
/// tempo-locked loops with a 1-bar intro and a 2-bar fade. Written once per mood/length to Caches.
enum MusicMood: String, Codable, CaseIterable, Identifiable {
    case upbeat, calm, corporate, cinematic
    var id: String { rawValue }
    var bpm: Double { switch self { case .upbeat: 118; case .calm: 76; case .corporate: 100; case .cinematic: 84 } }
}

enum MusicBed {
    static let sampleRate = 44_100.0

    static func url(_ mood: MusicMood, seconds: Double) throws -> URL {
        let dir = try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
            .appendingPathComponent("music-v1", isDirectory: true)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let len = max(4, (seconds * 2).rounded(.up) / 2)
        let url = dir.appendingPathComponent("\(mood.rawValue)-\(len).caf")
        if !FileManager.default.fileExists(atPath: url.path) { try render(mood, seconds: len, to: url) }
        return url
    }

    // Chord roots (MIDI) for a 4-bar progression per mood, and chord quality (minor = true).
    private static func progression(_ m: MusicMood) -> [(Int, Bool)] {
        switch m {
        case .upbeat: [(60, false), (67, false), (69, true), (65, false)]      // C G Am F
        case .calm: [(62, false), (66, true), (59, true), (67, false)]          // D F#m Bm G
        case .corporate: [(65, false), (60, false), (62, true), (70, false)]    // F C Dm Bb
        case .cinematic: [(57, true), (53, false), (60, false), (55, false)]    // Am F C G
        }
    }

    static func hz(_ midi: Double) -> Double { 440 * pow(2, (midi - 69) / 12) }

    static func render(_ mood: MusicMood, seconds: Double, to url: URL) throws {
        let sr = sampleRate
        let frames = Int(seconds * sr)
        let format = AVAudioFormat(standardFormatWithSampleRate: sr, channels: 2)!
        let buf = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: AVAudioFrameCount(frames))!
        buf.frameLength = AVAudioFrameCount(frames)
        let L = buf.floatChannelData![0], R = buf.floatChannelData![1]
        let beat = 60 / mood.bpm, bar = beat * 4
        let prog = progression(mood)
        var rng = SystemRandomNumberGenerator()
        var noiseLP = 0.0

        for i in 0..<frames {
            let t = Double(i) / sr
            let barIndex = Int(t / bar), inBar = t - Double(barIndex) * bar
            let beatIndex = Int(inBar / beat), inBeat = inBar - Double(beatIndex) * beat
            let (root, minor) = prog[barIndex % prog.count]
            let chord = [0.0, minor ? 3 : 4, 7].map { Double(root) + $0 }
            let white = Double.random(in: -1...1, using: &rng)
            noiseLP += (white - noiseLP) * 0.05
            var l = 0.0, r = 0.0

            switch mood {
            case .upbeat:
                let kick = sin(2 * .pi * (50 + 90 * exp(-inBeat * 30)) * inBeat) * exp(-inBeat * 9) * 0.7
                let offbeat = inBeat - beat / 2
                let hat = offbeat > 0 ? white * exp(-offbeat * 60) * 0.12 : 0
                let clap = (beatIndex % 2 == 1) ? white * exp(-inBeat * 25) * 0.18 : 0
                let bass = saw(hz(Double(root) - 24), t) * 0.16 * (inBeat < beat * 0.8 ? 1 : 0.2)
                let stabT = inBeat - beat * 0.5
                let stab = stabT > 0 ? chord.reduce(0) { $0 + saw(hz($1), t) } / 3 * exp(-stabT * 10) * 0.18 : 0
                l = kick + hat * 0.8 + clap + bass + stab * 0.9; r = kick + hat * 1.2 + clap + bass + stab * 1.1
            case .calm:
                let pad = chord.reduce(0) { $0 + sin(2 * .pi * hz($1) * t) + 0.3 * sin(2 * .pi * hz($1 + 12) * t * 1.003) } / 4
                let swell = 0.5 - 0.5 * cos(2 * .pi * inBar / bar)
                let arpNote = chord[(beatIndex + barIndex) % 3] + 12
                let pluck = sin(2 * .pi * hz(arpNote) * t) * exp(-inBeat * 4) * 0.12
                l = pad * (0.12 + 0.08 * swell) + pluck; r = pad * (0.12 + 0.08 * swell) * 0.9 + pluck * 1.1
            case .corporate:
                let eighth = beat / 2, inEighth = inBeat.truncatingRemainder(dividingBy: eighth)
                let step = Int(inBar / eighth)
                let note = chord[[0, 1, 2, 1][step % 4]] + (step % 8 >= 4 ? 12 : 0)
                let piano = (sin(2 * .pi * hz(note) * t) + 0.4 * sin(4 * .pi * hz(note) * t)) * exp(-inEighth * 7) * 0.13
                let kick = beatIndex % 2 == 0 ? sin(2 * .pi * (55 + 60 * exp(-inBeat * 30)) * inBeat) * exp(-inBeat * 10) * 0.45 : 0
                let shaker = noiseLP * 3 * exp(-inEighth * 40) * 0.08
                let bass = sin(2 * .pi * hz(Double(root) - 24) * t) * 0.18
                l = piano * 1.1 + kick + shaker + bass; r = piano * 0.9 + kick + shaker * 1.3 + bass
            case .cinematic:
                let drone = chord.reduce(0) { $0 + saw(hz($1 - 12), t) * 0.5 + sin(2 * .pi * hz($1 - 24) * t) } / 6
                let swell = min(inBar / (bar * 0.7), 1)
                let hitT = inBar - (barIndex % 2 == 0 ? 0 : beat * 2.5)
                let taiko = hitT >= 0 ? sin(2 * .pi * (45 + 40 * exp(-hitT * 20)) * hitT) * exp(-hitT * 5) * 0.6 + noiseLP * exp(-hitT * 12) * 0.4 : 0
                l = drone * (0.1 + 0.12 * swell) + taiko; r = drone * (0.1 + 0.12 * swell) * 1.05 + taiko
            }
            // 1-bar fade in, 2-bar fade out, gentle soft clip.
            let env = min(t / bar, 1) * min(max((seconds - t) / (bar * 2), 0), 1)
            L[i] = Float(tanh(l * env * 1.2) * 0.8); R[i] = Float(tanh(r * env * 1.2) * 0.8)
        }
        try? FileManager.default.removeItem(at: url)
        let file = try AVAudioFile(forWriting: url, settings: format.settings)
        try file.write(from: buf)
    }

    private static func saw(_ f: Double, _ t: Double) -> Double {
        // Band-limited-ish saw: first 6 harmonics.
        (1...6).reduce(0) { $0 + sin(2 * .pi * f * Double($1) * t) / Double($1) } * 0.6
    }
}
