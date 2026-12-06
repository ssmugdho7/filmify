import Foundation

/// Volume over time for one audio clip: its volume, fade in/out, and ducking under voice-over.
/// Returned as breakpoints; the composition ramps linearly between them.
enum AudioEnvelope {
    static let duckAttack = 0.3, duckRelease = 0.5

    /// - Parameters:
    ///   - voice: timeline intervals where someone is speaking (only used when `duckLevel` is set)
    static func points(for clip: Clip, voice: [ClosedRange<Double>], duckLevel: Double?) -> [(time: Double, gain: Float)] {
        var times: Set<Double> = [clip.start, clip.end]
        if clip.fadeIn > 0 { times.insert(clip.start + min(clip.fadeIn, clip.duration)) }
        if clip.fadeOut > 0 { times.insert(clip.end - min(clip.fadeOut, clip.duration)) }
        let speech = duckLevel == nil ? [] : merged(voice)
        for r in speech {
            for t in [r.lowerBound - duckAttack, r.lowerBound, r.upperBound, r.upperBound + duckRelease] where t > clip.start && t < clip.end {
                times.insert(t)
            }
        }
        return times.sorted().map { ($0, gain(clip, at: $0, speech: speech, duckLevel: duckLevel)) }
    }

    static func gain(_ clip: Clip, at t: Double, speech: [ClosedRange<Double>], duckLevel: Double?) -> Float {
        var g = Double(clip.volume)
        let local = t - clip.start
        if clip.fadeIn > 0 { g *= min(max(local / clip.fadeIn, 0), 1) }
        if clip.fadeOut > 0 { g *= min(max((clip.duration - local) / clip.fadeOut, 0), 1) }
        if let duck = duckLevel {
            var d = 1.0
            for r in speech {
                if r.contains(t) { d = duck; break }
                if t < r.lowerBound, t > r.lowerBound - duckAttack { d = min(d, 1 - (1 - duck) * (1 - (r.lowerBound - t) / duckAttack)) }
                if t > r.upperBound, t < r.upperBound + duckRelease { d = min(d, duck + (1 - duck) * (t - r.upperBound) / duckRelease) }
            }
            g *= d
        }
        return Float(g)
    }

    /// Joins overlapping or nearly touching speech (gaps under a second stay ducked, so music doesn't pump).
    static func merged(_ ranges: [ClosedRange<Double>]) -> [ClosedRange<Double>] {
        var out: [ClosedRange<Double>] = []
        for r in ranges.sorted(by: { $0.lowerBound < $1.lowerBound }) {
            if let last = out.last, r.lowerBound <= last.upperBound + 1.0 {
                out[out.count - 1] = last.lowerBound...max(last.upperBound, r.upperBound)
            } else { out.append(r) }
        }
        return out
    }
}
