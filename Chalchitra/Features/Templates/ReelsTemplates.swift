import Foundation

/// Ready-made 9:16 Reels layouts. Each returns a project the user fills with their own media.
struct ReelsTemplate: Identifiable {
    var id: String
    var titleKey: String
    var make: () -> Project

    static let all: [ReelsTemplate] = [
        ReelsTemplate(id: "hook-3-tips", titleKey: "template.hook3tips") {
            var p = Project(); p.aspect = .portrait9x16
            let lines = ["৩টি টিপস যা কেউ বলে না", "Tip 1", "Tip 2", "Tip 3", "Follow for more"]
            for (i, l) in lines.enumerated() {
                var c = Clip(content: .text(TextLayer(text: l, fontSize: i == 0 ? 110 : 96, animation: i == 0 ? .popIn : .slideIn)),
                             start: Double(i) * 2.5, duration: 2.5)
                c.baseTransform = Transform(x: 0.5, y: 0.3)
                p.tracks[1].clips.append(c)
            }
            p.tracks[0].clips.append(Clip(content: .solid(RGBA(r: 0.08, g: 0.08, b: 0.12)), start: 0, duration: 12.5))
            return p
        },
        ReelsTemplate(id: "before-after", titleKey: "template.beforeAfter") {
            var p = Project(); p.aspect = .portrait9x16
            var a = Clip(content: .text(TextLayer(text: "BEFORE", fontSize: 120, background: RGBA(r: 0.9, g: 0.2, b: 0.2), animation: .popIn)), start: 0, duration: 3)
            a.baseTransform = Transform(x: 0.5, y: 0.15)
            var b = Clip(content: .text(TextLayer(text: "AFTER", fontSize: 120, background: RGBA(r: 0.1, g: 0.7, b: 0.3), animation: .popIn)), start: 3, duration: 3)
            b.baseTransform = Transform(x: 0.5, y: 0.15); b.transitionIn = .whipPan
            p.tracks[1].clips = [a, b]
            return p
        },
        ReelsTemplate(id: "quote", titleKey: "template.quote") {
            var p = Project(); p.aspect = .portrait9x16
            p.tracks[0].clips = [Clip(content: .solid(RGBA(r: 0.12, g: 0.05, b: 0.2)), start: 0, duration: 8)]
            var q = Clip(content: .text(TextLayer(text: "“আপনার উক্তি এখানে”", fontSize: 88, animation: .typewriter)), start: 0.3, duration: 7.7)
            q.baseTransform = Transform(x: 0.5, y: 0.45)
            p.tracks[1].clips = [q]
            return p
        },
        ReelsTemplate(id: "product", titleKey: "template.product") {
            var p = Project(); p.aspect = .portrait9x16
            let texts = ["NEW", "Product Name", "৳ 999", "Order Now"]
            for (i, t) in texts.enumerated() {
                var c = Clip(content: .text(TextLayer(text: t, fontSize: 100, color: i == 2 ? RGBA(r: 1, g: 0.85, b: 0.1) : .white,
                                                      animation: [.popIn, .fadeUp, .bounce, .glow][i])), start: Double(i) * 1.5, duration: 6 - Double(i) * 1.5)
                c.baseTransform = Transform(x: 0.5, y: 0.2 + Double(i) * 0.18)
                p.tracks[1].clips.append(c)
            }
            return p
        },
    ]
}
