import Foundation

/// Ready-made styled text you drag onto the preview or the timeline.
struct TextPreset: Identifiable, Hashable {
    var id: String
    var en: String
    var bn: String
    var size: Double = 96
    var color: RGBA = .white
    var stroke: RGBA? = nil
    var strokeWidth: Double = 0
    var box: RGBA? = nil
    var animation: TextAnimation
    var x: Double = 0.5
    var y: Double = 0.5
    var duration: Double = 4
    /// Uses the Brand Kit's colour for the box (or the text when there is no box).
    var brandRole: BrandKit.Role? = nil
    var bold = true

    static let dragPrefix = "textpreset:"
    var dragID: String { Self.dragPrefix + id }

    func layer(bangla: Bool, brand: BrandKit? = nil) -> TextLayer {
        var t = TextLayer(text: bangla ? bn : en)
        t.fontName = bold ? (brand?.headingFont ?? "Hind Siliguri Bold") : (brand?.bodyFont ?? "Hind Siliguri")
        t.fontSize = size; t.color = color; t.stroke = stroke; t.strokeWidth = strokeWidth
        t.background = box; t.animation = animation
        if let role = brandRole, let brand {
            if box != nil { t.background = brand.color(role) } else { t.color = brand.color(role) }
        }
        return t
    }

    func clip(at time: Double, bangla: Bool, brand: BrandKit? = nil, position: (x: Double, y: Double)? = nil) -> Clip {
        var c = Clip(content: .text(layer(bangla: bangla, brand: brand)), start: time, duration: duration)
        c.baseTransform = Transform(x: position?.x ?? x, y: position?.y ?? y)
        return c
    }

    static func find(_ dragID: String) -> TextPreset? {
        guard dragID.hasPrefix(dragPrefix) else { return nil }
        let id = String(dragID.dropFirst(dragPrefix.count))
        return all.first { $0.id == id }
    }

    static let yellow = RGBA(r: 1, g: 0.84, b: 0.1), red = RGBA(r: 0.92, g: 0.16, b: 0.18)
    static let green = RGBA(r: 0.1, g: 0.68, b: 0.35), black = RGBA(r: 0, g: 0, b: 0), cyan = RGBA(r: 0.2, g: 0.95, b: 1)

    static let all: [TextPreset] = [
        TextPreset(id: "title-pop", en: "Big Title", bn: "বড় শিরোনাম", size: 130, animation: .popIn, y: 0.4),
        TextPreset(id: "title-slam", en: "BOOM!", bn: "দারুণ!", size: 160, color: yellow, stroke: black, strokeWidth: 8, animation: .slam, y: 0.4),
        TextPreset(id: "outline", en: "Outline Title", bn: "আউটলাইন লেখা", size: 120, stroke: black, strokeWidth: 10, animation: .fadeUp, y: 0.4),
        TextPreset(id: "subtitle", en: "A short subtitle line", bn: "ছোট একটি সাবটাইটেল", size: 64, animation: .fadeUp, y: 0.55, bold: false),
        TextPreset(id: "lower-third", en: "Your Name · Title", bn: "আপনার নাম · পদবি", size: 56, box: RGBA(r: 0.1, g: 0.1, b: 0.14, a: 0.85),
                   animation: .slideIn, y: 0.82, brandRole: .primary),
        TextPreset(id: "subscribe", en: "SUBSCRIBE", bn: "সাবস্ক্রাইব করুন", size: 72, box: red, animation: .bounce, y: 0.8),
        TextPreset(id: "follow", en: "@yourhandle", bn: "@আপনারপেজ", size: 60, color: RGBA(r: 0.08, g: 0.08, b: 0.1), box: RGBA(r: 1, g: 1, b: 1, a: 0.92), animation: .slideUp,
                   y: 0.88, brandRole: .light, bold: false),
        TextPreset(id: "price", en: "৳ 999 only", bn: "মাত্র ৳ ৯৯৯", size: 120, color: yellow, stroke: black, strokeWidth: 6, animation: .popIn,
                   y: 0.62, brandRole: .secondary),
        TextPreset(id: "sale", en: "50% OFF", bn: "৫০% ছাড়", size: 110, box: red, animation: .slam, y: 0.3, brandRole: .primary),
        TextPreset(id: "new", en: "NEW", bn: "নতুন", size: 90, color: black, box: yellow, animation: .spinIn, x: 0.2, y: 0.15, brandRole: .secondary),
        TextPreset(id: "cta", en: "Order Now →", bn: "এখনই অর্ডার করুন →", size: 80, box: green, animation: .bounce, y: 0.78, brandRole: .accent),
        TextPreset(id: "question", en: "Did you know?", bn: "আপনি কি জানেন?", size: 100, animation: .blurIn, y: 0.35),
        TextPreset(id: "neon", en: "OPEN NOW", bn: "খোলা আছে", size: 120, color: cyan, animation: .flicker, y: 0.45),
        TextPreset(id: "glow", en: "Glow Text", bn: "উজ্জ্বল লেখা", size: 110, color: RGBA(r: 1, g: 0.5, b: 0.9), animation: .glow, y: 0.45),
        TextPreset(id: "typewriter", en: "Typing it out…", bn: "লিখে দেখাচ্ছি…", size: 80, animation: .typewriter, y: 0.5, duration: 5, bold: false),
        TextPreset(id: "words", en: "One word at a time", bn: "একটি করে শব্দ", size: 96, animation: .wordByWord, y: 0.5),
        TextPreset(id: "chapter", en: "Chapter 1", bn: "অধ্যায় ১", size: 90, box: RGBA(r: 0, g: 0, b: 0, a: 0.75), animation: .wipe, y: 0.5),
        TextPreset(id: "quote", en: "“Your quote here”", bn: "“আপনার উক্তি এখানে”", size: 88, animation: .fadeUp, y: 0.45, duration: 6, bold: false),
        TextPreset(id: "step", en: "Step 1", bn: "ধাপ ১", size: 84, box: RGBA(r: 0.16, g: 0.55, b: 0.98), animation: .slideUp, x: 0.25, y: 0.2, brandRole: .accent),
        TextPreset(id: "countdown", en: "3 · 2 · 1", bn: "৩ · ২ · ১", size: 150, animation: .wordByWord, y: 0.45, duration: 3),
    ]
}
