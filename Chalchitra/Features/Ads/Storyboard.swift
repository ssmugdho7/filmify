import Foundation

/// What an ad says, scene by scene. Written by an AI text model (strict JSON) or by the rule-based
/// writer below, then turned into a timeline by `TemplateEngine` using a template's look.
struct AdStoryboard: Codable, Equatable {
    var title: String
    var language: String = "en"           // "en" or "bn"
    var musicMood: MusicMood = .upbeat
    var scenes: [AdScene]

    var isBangla: Bool { language == "bn" }
}

struct AdScene: Codable, Equatable {
    enum Kind: String, Codable, CaseIterable {
        case hook, product, feature, price, testimonial, before, after, step, cta, quote, countdown, greeting, title, endCard
    }
    var kind: Kind
    var headline: String
    var subhead: String? = nil
    var price: String? = nil
    var oldPrice: String? = nil
    var bullets: [String]? = nil
    /// Index into the user's images (cycled); nil = no image in this scene.
    var imageIndex: Int? = nil
    /// Spoken over this scene. nil or empty = no voice, the scene uses `seconds`.
    var voice: String? = nil
    var seconds: Double? = nil
}

/// What the user gives "Make an ad".
struct AdBrief: Equatable {
    var product = ""
    var context = ""          // description, features, offer, audience
    var script = ""           // optional: exact words to speak
    var price = ""
    var oldPrice = ""
    var cta = ""
    var language: AppLanguage = .en
    var tone: AIWriter.Tone = .promotional
    var seconds = 30
    var imageCount = 0
    var templateID = "product-ad"
}

enum StoryboardError: LocalizedError {
    case invalid(String)
    var errorDescription: String? {
        switch self { case .invalid(let why): return "The AI storyboard could not be used (\(why)). Using the built-in writer instead." }
    }
}

enum StoryboardWriter {
    // MARK: Rule-based (no API key needed)

    static let priceRegex = try! NSRegularExpression(
        pattern: #"(৳|Tk\.?|BDT|টাকা|\$|₹|€|£)\s?[0-9০-৯][0-9০-৯,\.]*|[0-9০-৯][0-9০-৯,\.]*\s?(৳|tk|taka|টাকা|BDT|/-)"#, options: [.caseInsensitive])
    static let percentRegex = try! NSRegularExpression(pattern: #"[0-9০-৯]+\s?%\s?(off|ছাড়|discount)?"#, options: [.caseInsensitive])
    static let ctaWords = ["order", "buy", "shop", "call", "visit", "subscribe", "follow", "book", "register", "sign up", "download",
                           "join", "dm", "inbox", "অর্ডার", "কিনুন", "কল", "ভিজিট", "সাবস্ক্রাইব", "ফলো", "বুক", "রেজিস্টার", "ডাউনলোড",
                           "যোগ দিন", "ইনবক্স", "মেসেজ"]

    static func firstMatch(_ re: NSRegularExpression, in s: String) -> String? {
        guard let m = re.firstMatch(in: s, range: NSRange(s.startIndex..., in: s)), let r = Range(m.range, in: s) else { return nil }
        return String(s[r]).trimmingCharacters(in: CharacterSet.whitespaces.union(CharacterSet(charactersIn: ".,")))
    }

    static func isCTA(_ s: String) -> Bool { let l = s.lowercased(); return ctaWords.contains { l.contains($0) } }

    /// Short on-screen version of a spoken sentence (the voice keeps the full sentence).
    static func headline(from sentence: String, maxWords: Int = 7) -> String {
        var s = sentence.trimmingCharacters(in: .whitespacesAndNewlines)
        while let last = s.last, ".।!,;:".contains(last) { s.removeLast() }
        let words = s.split(separator: " ")
        return words.count <= maxWords ? s : words.prefix(maxWords).joined(separator: " ") + "…"
    }

    static func sentences(_ text: String) -> [String] {
        ScriptToVideoEngine.scenes(from: text).flatMap { para -> [String] in
            var out: [String] = [], cur = ""
            for ch in para { cur.append(ch); if ".!?।".contains(ch) { out.append(cur); cur = "" } }
            out.append(cur)
            return out.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        }
    }

    static func ruleBased(_ b: AdBrief) -> AdStoryboard {
        let bn = b.language == .bn
        let T = { (en: String, bnText: String) in bn ? bnText : en }
        let product = b.product.isEmpty ? T("Our product", "আমাদের পণ্য") : b.product
        let cta = !b.cta.isEmpty ? b.cta : T("Order now", "এখনই অর্ডার করুন")
        var scenes: [AdScene] = []
        var img = 0
        func nextImage() -> Int? { guard b.imageCount > 0 else { return nil }; defer { img += 1 }; return img % b.imageCount }

        if !b.script.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
            let lines = sentences(b.script)
            for (i, line) in lines.enumerated() {
                let price = firstMatch(priceRegex, in: line) ?? firstMatch(percentRegex, in: line)
                var s = AdScene(kind: .feature, headline: headline(from: line), voice: line)
                if i == 0 { s.kind = .hook; s.imageIndex = nextImage() }
                else if i == lines.count - 1 && (isCTA(line) || lines.count > 2) { s.kind = .cta; s.headline = isCTA(line) ? headline(from: line, maxWords: 5) : cta }
                else if let price { s.kind = .price; s.price = price; s.headline = product; s.imageIndex = nextImage() }
                else { s.kind = i == 1 ? .product : .feature; s.imageIndex = nextImage() }
                scenes.append(s)
            }
            if !scenes.contains(where: { $0.kind == .cta }) {
                scenes.append(AdScene(kind: .cta, headline: cta, subhead: nil, voice: nil, seconds: 2.5))
            }
        } else {
            // Write a short ad from the product and context.
            let points = b.context.components(separatedBy: CharacterSet(charactersIn: "\n,;।.•"))
                .map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { $0.count > 2 }
            let maxFeatures = max(1, min(3, (b.seconds - 10) / 5))
            scenes.append(AdScene(kind: .hook, headline: T("Meet \(product)", "নতুন এসেছে \(product)"),
                                  subhead: points.first.map { headline(from: $0, maxWords: 8) },
                                  imageIndex: nextImage(),
                                  voice: T("Meet \(product).", "চলে এসেছে \(product)।") + (points.first.map { " " + $0 + (bn ? "।" : ".") } ?? "")))
            for p in points.dropFirst().prefix(maxFeatures) {
                scenes.append(AdScene(kind: .feature, headline: headline(from: p, maxWords: 6), imageIndex: nextImage(),
                                      voice: p + (bn ? "।" : ".")))
            }
            if !b.price.isEmpty {
                let line = b.oldPrice.isEmpty ? T("Now only \(b.price).", "এখন মাত্র \(b.price)।")
                    : T("Was \(b.oldPrice), now only \(b.price).", "আগে ছিল \(b.oldPrice), এখন মাত্র \(b.price)।")
                scenes.append(AdScene(kind: .price, headline: product, price: b.price, oldPrice: b.oldPrice.isEmpty ? nil : b.oldPrice,
                                      imageIndex: nextImage(), voice: line))
            }
            scenes.append(AdScene(kind: .cta, headline: cta, voice: cta + (bn ? "।" : "!")))
        }
        let mood: MusicMood = b.tone == .storytelling ? .cinematic : b.tone == .educational ? .corporate : .upbeat
        return AdStoryboard(title: product, language: bn ? "bn" : "en", musicMood: mood, scenes: scenes)
    }

    // MARK: AI-written (strict JSON, validated)

    static let schemaDescription = """
    {"title": string, "language": "en"|"bn", "musicMood": "upbeat"|"calm"|"corporate"|"cinematic",
     "scenes": [{"kind": one of \(AdScene.Kind.allCases.map(\.rawValue)),
                 "headline": string (max 7 words, shown big on screen),
                 "subhead": string|null (max 10 words), "price": string|null, "oldPrice": string|null,
                 "bullets": [string]|null (max 3, max 5 words each),
                 "imageIndex": integer|null (0-based index of the user's images to show),
                 "voice": string (one or two spoken sentences for this scene),
                 "seconds": number|null}]}
    """

    static func aiStoryboard(_ m: TextModel, brief b: AdBrief) async throws -> AdStoryboard {
        let lang = b.language == .bn ? "Bangla (বাংলা), natural Bangladeshi spoken style" : "English"
        let prompt = """
        Write a \(b.seconds)-second \(b.tone.rawValue) video ad storyboard in \(lang).
        Product or brand: \(b.product)
        Details: \(b.context)
        \(b.price.isEmpty ? "" : "Price: \(b.price)\(b.oldPrice.isEmpty ? "" : " (was \(b.oldPrice))")")
        Call to action: \(b.cta.isEmpty ? "choose a fitting one" : b.cta)
        The user has \(b.imageCount) product image(s)\(b.imageCount > 0 ? "; use imageIndex 0...\(b.imageCount - 1)" : "; set imageIndex to null").
        \(b.script.isEmpty ? "" : "Use exactly this script for the voice lines, split into scenes:\n\(b.script)")
        Start with a hook, end with a "cta" scene. 4 to 8 scenes. Only claims supported by the details above.
        Reply with JSON only, matching:
        \(schemaDescription)
        """
        let raw = try await m.complete(system: "You are a direct-response video ad writer. Reply with one JSON object and nothing else.",
                                       prompt: prompt, maxTokens: 3000)
        return try validate(parse(raw), imageCount: b.imageCount)
    }

    /// Pulls the JSON object out of a reply (models sometimes wrap it in ``` fences).
    static func parse(_ raw: String) throws -> AdStoryboard {
        guard let start = raw.firstIndex(of: "{"), let end = raw.lastIndex(of: "}") else { throw StoryboardError.invalid("no JSON") }
        let json = String(raw[start...end])
        do { return try JSONDecoder().decode(AdStoryboard.self, from: Data(json.utf8)) }
        catch { throw StoryboardError.invalid("JSON did not match the schema") }
    }

    static func validate(_ s: AdStoryboard, imageCount: Int) throws -> AdStoryboard {
        var s = s
        guard !s.scenes.isEmpty else { throw StoryboardError.invalid("no scenes") }
        guard s.scenes.count <= 12 else { throw StoryboardError.invalid("too many scenes") }
        s.language = s.language == "bn" ? "bn" : "en"
        s.scenes = s.scenes.compactMap { sc in
            var sc = sc
            sc.headline = headline(from: sc.headline, maxWords: 9)
            guard !sc.headline.isEmpty else { return nil }
            if let i = sc.imageIndex { sc.imageIndex = imageCount > 0 ? abs(i) % imageCount : nil }
            sc.bullets = sc.bullets.map { Array($0.prefix(3)) }
            if let sec = sc.seconds { sc.seconds = min(max(sec, 1), 15) }
            return sc
        }
        guard !s.scenes.isEmpty else { throw StoryboardError.invalid("empty headlines") }
        return s
    }
}
