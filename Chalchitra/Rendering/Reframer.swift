import CoreImage
import CoreGraphics

enum Reframer {
    static func reframe(_ image: CIImage, from src: CGSize, to dst: CGSize, mode: ReframeMode) -> CIImage {
        let dstRect = CGRect(origin: .zero, size: dst)
        if src == dst { return image.cropped(to: dstRect) }
        let fitScale = min(dst.width / src.width, dst.height / src.height)
        let fillScale = max(dst.width / src.width, dst.height / src.height)
        func centered(_ s: CGFloat) -> CIImage {
            let w = src.width * s, h = src.height * s
            return image.transformed(by: CGAffineTransform(scaleX: s, y: s)
                .concatenating(CGAffineTransform(translationX: (dst.width - w) / 2, y: (dst.height - h) / 2)))
        }
        switch mode {
        case .fill:
            return centered(fillScale).cropped(to: dstRect)
        case .fit:
            let black = CIImage(color: .black).cropped(to: dstRect)
            return centered(fitScale).composited(over: black).cropped(to: dstRect)
        case .blurFill:
            let bg = centered(fillScale).clampedToExtent().applyingGaussianBlur(sigma: 40)
                .applyingFilter("CIColorControls", parameters: [kCIInputBrightnessKey: -0.12, kCIInputSaturationKey: 1.1])
                .cropped(to: dstRect)
            return centered(fitScale).composited(over: bg).cropped(to: dstRect)
        }
    }
}
