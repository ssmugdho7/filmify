import Foundation

extension Easing {
    func apply(_ t: Double) -> Double {
        let t = min(max(t, 0), 1)
        switch self {
        case .linear: return t
        case .easeIn: return t * t
        case .easeOut: return 1 - (1 - t) * (1 - t)
        case .easeInOut: return t < 0.5 ? 2 * t * t : 1 - pow(-2 * t + 2, 2) / 2
        }
    }
}

extension Clip {
    /// Transform at a time local to the clip (0 = clip start), including fades.
    func transform(atLocal t: Double) -> Transform {
        var tr = baseTransform
        let keys = keyframes.sorted { $0.time < $1.time }
        if let first = keys.first, let last = keys.last {
            if t <= first.time { tr = first.transform }
            else if t >= last.time { tr = last.transform }
            else if let i = keys.firstIndex(where: { $0.time > t }) {
                let a = keys[i - 1], b = keys[i]
                let p = b.easing.apply((t - a.time) / (b.time - a.time))
                func mix(_ x: Double, _ y: Double) -> Double { x + (y - x) * p }
                tr = Transform(x: mix(a.transform.x, b.transform.x), y: mix(a.transform.y, b.transform.y),
                               scale: mix(a.transform.scale, b.transform.scale),
                               rotation: mix(a.transform.rotation, b.transform.rotation),
                               opacity: mix(a.transform.opacity, b.transform.opacity),
                               stretchX: mix(a.transform.stretchX ?? 1, b.transform.stretchX ?? 1),
                               stretchY: mix(a.transform.stretchY ?? 1, b.transform.stretchY ?? 1))
            }
        }
        var fade = 1.0
        if fadeIn > 0 { fade = min(fade, t / fadeIn) }
        if fadeOut > 0 { fade = min(fade, (duration - t) / fadeOut) }
        tr.opacity *= min(max(fade, 0), 1)
        return tr
    }
}
