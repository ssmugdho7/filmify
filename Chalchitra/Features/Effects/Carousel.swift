import CoreImage
import Foundation

/// 2.5D photo carousel: cards on a ring (or cover-flow row) rotating over time.
enum CarouselRenderer {
    static func image(_ c: CarouselLayer, time: Double, canvas: CGSize, images: [CIImage]) -> CIImage {
        guard !images.isEmpty else { return .empty() }
        let n = Double(images.count)
        let spin = time / c.secondsPerTurn * 2 * .pi
        let cardH = canvas.height * 0.55
        var cards: [(depth: Double, image: CIImage)] = []
        for (i, img) in images.enumerated() {
            let e = img.extent
            guard e.height > 0 else { continue }
            let base = img.transformed(by: CGAffineTransform(translationX: -e.minX, y: -e.minY)
                .scaledBy(x: cardH / e.height, y: cardH / e.height))
            let w = base.extent.width
            let angle: Double, x: Double, depth: Double, scale: Double
            switch c.layout {
            case .ring:
                angle = Double(i) / n * 2 * .pi + spin
                x = sin(angle) * canvas.width * 0.32
                depth = cos(angle)
                scale = 0.6 + 0.4 * (depth + 1) / 2
            case .coverFlow:
                let pos = Double(i) - (spin / (2 * .pi) * n).truncatingRemainder(dividingBy: n)
                angle = max(min(pos, 1), -1) * .pi / 3
                x = pos * w * 0.45 + (pos == 0 ? 0 : (pos > 0 ? 1 : -1) * w * 0.3)
                depth = -abs(pos)
                scale = pos == 0 ? 1 : 0.8
            }
            // perspective squeeze based on angle
            let squeeze = max(abs(cos(angle)), 0.15)
            let inset = cardH * 0.08 * sin(angle)
            let persp = base.applyingFilter("CIPerspectiveTransform", parameters: [
                "inputTopLeft": CIVector(x: w * (1 - squeeze) / 2, y: cardH - max(inset, 0)),
                "inputTopRight": CIVector(x: w - w * (1 - squeeze) / 2, y: cardH + min(inset, 0)),
                "inputBottomLeft": CIVector(x: w * (1 - squeeze) / 2, y: max(inset, 0)),
                "inputBottomRight": CIVector(x: w - w * (1 - squeeze) / 2, y: -min(inset, 0)),
            ])
            let pe = persp.extent
            let placed = persp.transformed(by: CGAffineTransform(translationX: -pe.midX, y: -pe.midY)
                .concatenating(CGAffineTransform(scaleX: scale, y: scale))
                .concatenating(CGAffineTransform(translationX: canvas.width / 2 + x, y: canvas.height / 2)))
            let shade = 0.5 + 0.5 * (depth + 1) / 2
            cards.append((depth, placed.applyingFilter("CIColorControls", parameters: [kCIInputBrightnessKey: (shade - 1) * 0.5])))
        }
        return cards.sorted { $0.depth < $1.depth }
            .reduce(CIImage.empty()) { $1.image.composited(over: $0) }
    }
}
