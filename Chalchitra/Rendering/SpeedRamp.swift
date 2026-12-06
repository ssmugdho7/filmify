import Foundation

/// Keyframed speed: `ramp` holds speeds at evenly spaced points across the clip's source, linear in between.
/// The source is cut into a fixed number of slices, each played at its own speed, so the output length is
/// exactly proportional to the source length (which keeps trimming and splitting simple).
enum SpeedRamp {
    static let slices = 64
    static let minSpeed = 0.1, maxSpeed = 8.0

    struct Slice: Equatable {
        var sourceStart: Double   // offset inside the source span (s)
        var sourceLength: Double
        var outputStart: Double   // offset inside the clip on the timeline (s)
        var outputLength: Double
    }

    /// Ready-made curves.
    static let presets: [(key: String, values: [Double])] = [
        ("ramp.montage", [3, 0.5, 3, 0.5, 3]),
        ("ramp.hero", [1.5, 1.5, 0.3, 0.3, 1.5]),
        ("ramp.bullet", [2, 2, 0.2, 2, 2]),
        ("ramp.speedUp", [0.5, 1, 2, 4]),
        ("ramp.slowDown", [4, 2, 1, 0.5]),
        ("ramp.flash", [1, 4, 4, 1]),
    ]

    static func speed(_ ramp: [Double], at u: Double) -> Double {
        guard ramp.count > 1 else { return clamp(ramp.first ?? 1) }
        let x = min(max(u, 0), 1) * Double(ramp.count - 1)
        let i = min(Int(x), ramp.count - 2), f = x - Double(i)
        return clamp(ramp[i] + (ramp[i + 1] - ramp[i]) * f)
    }

    static func clamp(_ v: Double) -> Double { min(max(v, minSpeed), maxSpeed) }

    /// Timeline seconds per source second, averaged over the whole clip.
    static func stretch(_ ramp: [Double]) -> Double {
        (0..<slices).reduce(0) { $0 + 1 / speed(ramp, at: (Double($1) + 0.5) / Double(slices)) } / Double(slices)
    }

    static func slices(_ ramp: [Double], sourceSpan: Double) -> [Slice] {
        let len = sourceSpan / Double(slices)
        var out: [Slice] = [], t = 0.0
        for i in 0..<slices {
            let o = len / speed(ramp, at: (Double(i) + 0.5) / Double(slices))
            out.append(Slice(sourceStart: Double(i) * len, sourceLength: len, outputStart: t, outputLength: o))
            t += o
        }
        return out
    }

    /// Source offset (from sourceIn) shown at a time local to the clip.
    static func sourceOffset(_ ramp: [Double], sourceSpan: Double, localTime t: Double) -> Double {
        let all = slices(ramp, sourceSpan: sourceSpan)
        guard let s = all.last(where: { $0.outputStart <= t }) else { return 0 }
        let f = min(max((t - s.outputStart) / s.outputLength, 0), 1)
        return s.sourceStart + f * s.sourceLength
    }
}

extension Clip {
    var hasSpeedRamp: Bool { (speedRamp?.count ?? 0) >= 2 }

    /// Seconds of source media this clip plays.
    var sourceSpan: Double {
        if hasSpeedRamp, let r = speedRamp { return duration / SpeedRamp.stretch(r) }
        return duration * speed
    }

    /// Time in the source media shown at a time local to the clip.
    func sourceTime(atLocal t: Double) -> Double {
        if hasSpeedRamp, let r = speedRamp { return sourceIn + SpeedRamp.sourceOffset(r, sourceSpan: sourceSpan, localTime: t) }
        return sourceIn + t * speed
    }

    /// Sets or clears the speed curve, keeping the same stretch of source and adjusting the clip's length.
    mutating func setSpeedRamp(_ ramp: [Double]?) {
        let span = sourceSpan
        if let ramp, ramp.count >= 2 {
            speedRamp = ramp.map(SpeedRamp.clamp)
            duration = span * SpeedRamp.stretch(speedRamp!)
        } else {
            speedRamp = nil
            duration = span / speed
        }
    }
}
