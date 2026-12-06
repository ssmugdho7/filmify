import Foundation

/// A template is a look (background, type, motion, sound) plus sample scenes in English and Bangla.
/// The same template renders at 9:16, 1:1, 4:5 and 16:9; scene timing stretches to the voice-over.
struct AdTemplate: Identifiable {
    enum Category: String, CaseIterable { case sell, social, youtube, business, festival }
    enum Background: Equatable { case brandGradient, dark, light, warm, festive(RGBA, RGBA), image }

    var id: String
    var titleKey: String
    var category: Category
    var background: Background
    var headlineAnim: TextAnimation = .popIn
    var subAnim: TextAnimation = .fadeUp
    var transition: TransitionKind = .slideLeft
    var sceneSFX: SoundEffect? = .whoosh
    var mood: MusicMood = .upbeat
    var caps = false
    /// Burn the voice-over in as captions too.
    var captions = false
    var captionStyle: CaptionStyleID = .boldPop
    /// A soft accent circle behind the product image.
    var accentBlob = true
    var showVisualizer = false
    var sampleEN: [AdScene]
    var sampleBN: [AdScene]

    func sample(bangla: Bool) -> AdStoryboard {
        AdStoryboard(title: id, language: bangla ? "bn" : "en", musicMood: mood, scenes: bangla ? sampleBN : sampleEN)
    }

    static func find(_ id: String) -> AdTemplate { all.first { $0.id == id } ?? all[0] }
}

private func S(_ k: AdScene.Kind, _ h: String, sub: String? = nil, price: String? = nil, old: String? = nil,
               bullets: [String]? = nil, img: Int? = nil, voice: String? = nil, sec: Double? = nil) -> AdScene {
    AdScene(kind: k, headline: h, subhead: sub, price: price, oldPrice: old, bullets: bullets, imageIndex: img, voice: voice, seconds: sec)
}

extension AdTemplate {
    static let all: [AdTemplate] = [
        AdTemplate(id: "product-ad", titleKey: "tpl.productAd", category: .sell, background: .brandGradient,
                   sampleEN: [S(.hook, "Meet the new Aroma Mug", sub: "Keeps tea hot for 6 hours", img: 0, sec: 3),
                              S(.feature, "Leak-proof lid", img: 0, sec: 2.5), S(.price, "Aroma Mug", price: "৳ 890", old: "৳ 1,200", img: 0, sec: 3),
                              S(.cta, "Order now", sub: "Free delivery in Dhaka", sec: 3)],
                   sampleBN: [S(.hook, "নতুন অ্যারোমা মগ", sub: "চা গরম থাকে ৬ ঘণ্টা", img: 0, sec: 3),
                              S(.feature, "লিক-প্রুফ ঢাকনা", img: 0, sec: 2.5), S(.price, "অ্যারোমা মগ", price: "৳ ৮৯০", old: "৳ ১,২০০", img: 0, sec: 3),
                              S(.cta, "এখনই অর্ডার করুন", sub: "ঢাকায় ফ্রি ডেলিভারি", sec: 3)]),
        AdTemplate(id: "flash-sale", titleKey: "tpl.flashSale", category: .sell, background: .festive(RGBA(r: 0.9, g: 0.1, b: 0.2), RGBA(r: 0.98, g: 0.55, b: 0.1)),
                   headlineAnim: .slam, transition: .flash, sceneSFX: .boom, caps: true,
                   sampleEN: [S(.hook, "Flash sale", sub: "48 hours only", sec: 2.5), S(.price, "Everything", price: "50% OFF", sec: 3),
                              S(.countdown, "Ends Friday midnight", sec: 2.5), S(.cta, "Shop now", sec: 2.5)],
                   sampleBN: [S(.hook, "ফ্ল্যাশ সেল", sub: "মাত্র ৪৮ ঘণ্টা", sec: 2.5), S(.price, "সব পণ্যে", price: "৫০% ছাড়", sec: 3),
                              S(.countdown, "শুক্রবার রাত ১২টায় শেষ", sec: 2.5), S(.cta, "এখনই কিনুন", sec: 2.5)]),
        AdTemplate(id: "new-arrival", titleKey: "tpl.newArrival", category: .sell, background: .light, headlineAnim: .blurIn,
                   transition: .iris, sceneSFX: .sparkle, mood: .calm,
                   sampleEN: [S(.hook, "Just arrived", sub: "Summer collection", img: 0, sec: 3), S(.product, "Soft cotton, 6 colours", img: 1, sec: 3),
                              S(.cta, "Shop the drop", sub: "Link in bio", sec: 3)],
                   sampleBN: [S(.hook, "নতুন এসেছে", sub: "সামার কালেকশন", img: 0, sec: 3), S(.product, "নরম সুতি, ৬টি রঙে", img: 1, sec: 3),
                              S(.cta, "এখনই দেখুন", sub: "লিংক বায়োতে", sec: 3)]),
        AdTemplate(id: "testimonial", titleKey: "tpl.testimonial", category: .social, background: .warm, headlineAnim: .fadeUp,
                   transition: .crossfade, sceneSFX: nil, mood: .calm, captions: true, captionStyle: .minimalLower,
                   sampleEN: [S(.testimonial, "“Best purchase this year!”", sub: "— Nusrat, Dhaka", sec: 4),
                              S(.testimonial, "“Delivery in one day.”", sub: "— Rafi, Chattogram", sec: 4), S(.cta, "Join 10,000 happy customers", sec: 3)],
                   sampleBN: [S(.testimonial, "“এ বছরের সেরা কেনাকাটা!”", sub: "— নুসরাত, ঢাকা", sec: 4),
                              S(.testimonial, "“এক দিনেই ডেলিভারি।”", sub: "— রাফি, চট্টগ্রাম", sec: 4), S(.cta, "১০,০০০ খুশি গ্রাহকের সাথে যোগ দিন", sec: 3)]),
        AdTemplate(id: "before-after", titleKey: "tpl.beforeAfter", category: .social, background: .dark, headlineAnim: .slam,
                   transition: .wipeRight, sceneSFX: .swipe, caps: true,
                   sampleEN: [S(.before, "Before", sub: "Dull, dry skin", img: 0, sec: 2.5), S(.after, "After", sub: "7 days later", img: 1, sec: 2.5),
                              S(.cta, "Try it today", sec: 2.5)],
                   sampleBN: [S(.before, "আগে", sub: "মলিন, শুষ্ক ত্বক", img: 0, sec: 2.5), S(.after, "পরে", sub: "৭ দিন পর", img: 1, sec: 2.5),
                              S(.cta, "আজই চেষ্টা করুন", sec: 2.5)]),
        AdTemplate(id: "three-tips", titleKey: "tpl.threeTips", category: .social, background: .dark, headlineAnim: .popIn,
                   transition: .slideUp, sceneSFX: .pop, captions: true,
                   sampleEN: [S(.hook, "3 tips nobody tells you", sec: 2.5), S(.step, "1. Drink water first", sec: 2.5),
                              S(.step, "2. Plan the night before", sec: 2.5), S(.step, "3. Walk 10 minutes", sec: 2.5), S(.cta, "Follow for more", sec: 2)],
                   sampleBN: [S(.hook, "৩টি টিপস যা কেউ বলে না", sec: 2.5), S(.step, "১. আগে পানি পান করুন", sec: 2.5),
                              S(.step, "২. আগের রাতে পরিকল্পনা", sec: 2.5), S(.step, "৩. ১০ মিনিট হাঁটুন", sec: 2.5), S(.cta, "আরও জানতে ফলো করুন", sec: 2)]),
        AdTemplate(id: "how-to", titleKey: "tpl.howTo", category: .business, background: .light, headlineAnim: .slideIn,
                   transition: .slideLeft, sceneSFX: .click, mood: .corporate, captions: true, captionStyle: .clean,
                   sampleEN: [S(.title, "How to set up in 3 steps", sec: 2.5), S(.step, "Step 1: Download the app", img: 0, sec: 3),
                              S(.step, "Step 2: Scan the code", img: 1, sec: 3), S(.step, "Step 3: You're ready", sec: 2.5)],
                   sampleBN: [S(.title, "৩ ধাপে সেটআপ করুন", sec: 2.5), S(.step, "ধাপ ১: অ্যাপ ডাউনলোড করুন", img: 0, sec: 3),
                              S(.step, "ধাপ ২: কোড স্ক্যান করুন", img: 1, sec: 3), S(.step, "ধাপ ৩: সব তৈরি", sec: 2.5)]),
        AdTemplate(id: "app-promo", titleKey: "tpl.appPromo", category: .business, background: .brandGradient, headlineAnim: .spinIn,
                   transition: .cube, sceneSFX: .notify, mood: .corporate,
                   sampleEN: [S(.hook, "Your shop, in your pocket", img: 0, sec: 3),
                              S(.feature, "Track orders live", bullets: ["Instant alerts", "bKash & card", "Bangla + English"], img: 1, sec: 3.5),
                              S(.cta, "Download free", sub: "App Store · Google Play", sec: 3)],
                   sampleBN: [S(.hook, "আপনার দোকান, আপনার পকেটে", img: 0, sec: 3),
                              S(.feature, "লাইভ অর্ডার ট্র্যাকিং", bullets: ["সঙ্গে সঙ্গে নোটিফিকেশন", "বিকাশ ও কার্ড", "বাংলা + ইংরেজি"], img: 1, sec: 3.5),
                              S(.cta, "ফ্রি ডাউনলোড করুন", sub: "অ্যাপ স্টোর · গুগল প্লে", sec: 3)]),
        AdTemplate(id: "restaurant-menu", titleKey: "tpl.restaurant", category: .business, background: .warm, headlineAnim: .fadeUp,
                   transition: .zoomIn, sceneSFX: .ding, mood: .calm,
                   sampleEN: [S(.hook, "Weekend special", sub: "Kacchi Biryani", img: 0, sec: 3), S(.price, "Full plate", price: "৳ 350", img: 0, sec: 3),
                              S(.cta, "Order on Foodpanda", sub: "Or call 01XXX-XXXXXX", sec: 3)],
                   sampleBN: [S(.hook, "উইকেন্ড স্পেশাল", sub: "কাচ্চি বিরিয়ানি", img: 0, sec: 3), S(.price, "ফুল প্লেট", price: "৳ ৩৫০", img: 0, sec: 3),
                              S(.cta, "ফুডপান্ডায় অর্ডার করুন", sub: "অথবা কল করুন ০১XXX-XXXXXX", sec: 3)]),
        AdTemplate(id: "real-estate", titleKey: "tpl.realEstate", category: .business, background: .image, headlineAnim: .wipe,
                   transition: .doors, sceneSFX: nil, mood: .cinematic, accentBlob: false,
                   sampleEN: [S(.hook, "3-bed apartment, Bashundhara", img: 0, sec: 3.5),
                              S(.feature, "1,450 sq ft", bullets: ["South-facing", "Lift & generator", "Ready to move"], img: 1, sec: 4),
                              S(.price, "Starting", price: "৳ 1.2 crore", img: 2, sec: 3), S(.cta, "Book a visit", sec: 3)],
                   sampleBN: [S(.hook, "৩ বেডের অ্যাপার্টমেন্ট, বসুন্ধরা", img: 0, sec: 3.5),
                              S(.feature, "১,৪৫০ বর্গফুট", bullets: ["দক্ষিণমুখী", "লিফট ও জেনারেটর", "রেডি টু মুভ"], img: 1, sec: 4),
                              S(.price, "শুরু", price: "৳ ১.২ কোটি", img: 2, sec: 3), S(.cta, "ভিজিট বুক করুন", sec: 3)]),
        AdTemplate(id: "event", titleKey: "tpl.event", category: .business, background: .festive(RGBA(r: 0.2, g: 0.05, b: 0.45), RGBA(r: 0.9, g: 0.2, b: 0.55)),
                   headlineAnim: .slam, transition: .zoomBlur, sceneSFX: .riser, caps: true,
                   sampleEN: [S(.title, "Dhaka Startup Summit", sub: "12 January · ICCB", sec: 3), S(.feature, "40 speakers", bullets: ["Workshops", "Investor hour", "Networking"], sec: 3.5),
                              S(.cta, "Register free", sub: "Seats are limited", sec: 3)],
                   sampleBN: [S(.title, "ঢাকা স্টার্টআপ সামিট", sub: "১২ জানুয়ারি · আইসিসিবি", sec: 3), S(.feature, "৪০ জন বক্তা", bullets: ["কর্মশালা", "ইনভেস্টর আওয়ার", "নেটওয়ার্কিং"], sec: 3.5),
                              S(.cta, "ফ্রি রেজিস্ট্রেশন", sub: "আসন সীমিত", sec: 3)]),
        AdTemplate(id: "course", titleKey: "tpl.course", category: .business, background: .brandGradient, headlineAnim: .fadeUp,
                   transition: .blurIn, sceneSFX: .ding, mood: .corporate,
                   sampleEN: [S(.hook, "Learn video editing in 30 days", sec: 3), S(.feature, "Live classes", bullets: ["Bangla lessons", "Certificate", "Job support"], sec: 3.5),
                              S(.price, "Course fee", price: "৳ 2,500", old: "৳ 5,000", sec: 3), S(.cta, "Enrol today", sec: 2.5)],
                   sampleBN: [S(.hook, "৩০ দিনে ভিডিও এডিটিং শিখুন", sec: 3), S(.feature, "লাইভ ক্লাস", bullets: ["বাংলায় পাঠ", "সার্টিফিকেট", "চাকরি সহায়তা"], sec: 3.5),
                              S(.price, "কোর্স ফি", price: "৳ ২,৫০০", old: "৳ ৫,০০০", sec: 3), S(.cta, "আজই ভর্তি হোন", sec: 2.5)]),
        AdTemplate(id: "youtube-intro", titleKey: "tpl.ytIntro", category: .youtube, background: .dark, headlineAnim: .slam,
                   transition: .glitch, sceneSFX: .riser, mood: .cinematic, caps: true,
                   sampleEN: [S(.title, "Tech with Rahim", sub: "New video every Friday", sec: 4)],
                   sampleBN: [S(.title, "টেক উইথ রহিম", sub: "প্রতি শুক্রবার নতুন ভিডিও", sec: 4)]),
        AdTemplate(id: "youtube-outro", titleKey: "tpl.ytOutro", category: .youtube, background: .dark, headlineAnim: .bounce,
                   transition: .crossfade, sceneSFX: .pop, mood: .upbeat,
                   sampleEN: [S(.endCard, "Thanks for watching!", sub: "Subscribe & turn on the bell", sec: 6)],
                   sampleBN: [S(.endCard, "দেখার জন্য ধন্যবাদ!", sub: "সাবস্ক্রাইব করুন ও বেল আইকন চাপুন", sec: 6)]),
        AdTemplate(id: "lower-thirds", titleKey: "tpl.lowerThirds", category: .youtube, background: .image, headlineAnim: .slideIn,
                   transition: .none, sceneSFX: nil, mood: .calm, accentBlob: false,
                   sampleEN: [S(.title, "Dr. Farhana Ahmed", sub: "Nutritionist", img: 0, sec: 5)],
                   sampleBN: [S(.title, "ডা. ফারহানা আহমেদ", sub: "পুষ্টিবিদ", img: 0, sec: 5)]),
        AdTemplate(id: "quote", titleKey: "tpl.quote", category: .social, background: .festive(RGBA(r: 0.08, g: 0.1, b: 0.22), RGBA(r: 0.25, g: 0.1, b: 0.35)),
                   headlineAnim: .typewriter, transition: .crossfade, sceneSFX: nil, mood: .calm, accentBlob: false,
                   sampleEN: [S(.quote, "“Small steps every day add up.”", sub: "— Unknown", sec: 6)],
                   sampleBN: [S(.quote, "“প্রতিদিনের ছোট পদক্ষেপই বড় পরিবর্তন আনে।”", sub: "— অজানা", sec: 6)]),
        AdTemplate(id: "countdown", titleKey: "tpl.countdown", category: .sell, background: .dark, headlineAnim: .slam,
                   transition: .zoomOut, sceneSFX: .drumroll, caps: true,
                   sampleEN: [S(.countdown, "3", sec: 1), S(.countdown, "2", sec: 1), S(.countdown, "1", sec: 1), S(.hook, "We're live!", sub: "Grand opening sale", sec: 3)],
                   sampleBN: [S(.countdown, "৩", sec: 1), S(.countdown, "২", sec: 1), S(.countdown, "১", sec: 1), S(.hook, "শুরু হয়ে গেছে!", sub: "গ্র্যান্ড ওপেনিং সেল", sec: 3)]),
        AdTemplate(id: "eid", titleKey: "tpl.eid", category: .festival, background: .festive(RGBA(r: 0.02, g: 0.28, b: 0.22), RGBA(r: 0.75, g: 0.6, b: 0.2)),
                   headlineAnim: .glow, transition: .lightLeak, sceneSFX: .sparkle, mood: .calm, accentBlob: false,
                   sampleEN: [S(.greeting, "Eid Mubarak", sub: "Wishing you joy and peace", sec: 4), S(.endCard, "From all of us", sec: 3)],
                   sampleBN: [S(.greeting, "ঈদ মোবারক", sub: "আনন্দ ও শান্তিতে কাটুক আপনার ঈদ", sec: 4), S(.endCard, "আমাদের পক্ষ থেকে শুভেচ্ছা", sec: 3)]),
        AdTemplate(id: "puja", titleKey: "tpl.puja", category: .festival, background: .festive(RGBA(r: 0.7, g: 0.1, b: 0.1), RGBA(r: 0.98, g: 0.7, b: 0.1)),
                   headlineAnim: .glow, transition: .lightLeak, sceneSFX: .sparkle, mood: .calm, accentBlob: false,
                   sampleEN: [S(.greeting, "Shubho Durga Puja", sub: "May joy fill your home", sec: 4), S(.endCard, "Warm wishes", sec: 3)],
                   sampleBN: [S(.greeting, "শুভ দুর্গাপূজা", sub: "আনন্দে ভরে উঠুক আপনার ঘর", sec: 4), S(.endCard, "আন্তরিক শুভেচ্ছা", sec: 3)]),
        AdTemplate(id: "boishakh", titleKey: "tpl.boishakh", category: .festival, background: .festive(RGBA(r: 0.85, g: 0.15, b: 0.15), RGBA(r: 1, g: 1, b: 1)),
                   headlineAnim: .bounce, transition: .lightLeakPink, sceneSFX: .ding, mood: .upbeat, accentBlob: false,
                   sampleEN: [S(.greeting, "Shubho Noboborsho", sub: "Happy Bengali New Year 1434", sec: 4), S(.endCard, "Let the new year shine", sec: 3)],
                   sampleBN: [S(.greeting, "শুভ নববর্ষ", sub: "বাংলা নববর্ষ ১৪৩৪", sec: 4), S(.endCard, "নতুন বছর হোক আলোয় ভরা", sec: 3)]),
        AdTemplate(id: "hiring", titleKey: "tpl.hiring", category: .business, background: .brandGradient, headlineAnim: .slam,
                   transition: .slideUp, sceneSFX: .pop, mood: .corporate, caps: true,
                   sampleEN: [S(.hook, "We're hiring", sub: "Video Editor (full-time)", sec: 3),
                              S(.feature, "What you'll get", bullets: ["Competitive salary", "Hybrid work", "Learning budget"], sec: 3.5),
                              S(.cta, "Apply by 30 June", sub: "jobs@yourbrand.com", sec: 3)],
                   sampleBN: [S(.hook, "আমরা নিয়োগ দিচ্ছি", sub: "ভিডিও এডিটর (ফুল-টাইম)", sec: 3),
                              S(.feature, "যা পাবেন", bullets: ["আকর্ষণীয় বেতন", "হাইব্রিড কাজ", "শেখার বাজেট"], sec: 3.5),
                              S(.cta, "আবেদনের শেষ তারিখ ৩০ জুন", sub: "jobs@yourbrand.com", sec: 3)]),
        AdTemplate(id: "podcast-clip", titleKey: "tpl.podcast", category: .youtube, background: .dark, headlineAnim: .fadeUp,
                   transition: .crossfade, sceneSFX: nil, mood: .calm, captions: true, captionStyle: .karaoke, accentBlob: false,
                   showVisualizer: true,
                   sampleEN: [S(.title, "The Startup Adda · Ep 12", sub: "Building in Bangladesh", sec: 6)],
                   sampleBN: [S(.title, "স্টার্টআপ আড্ডা · পর্ব ১২", sub: "বাংলাদেশে ব্যবসা গড়া", sec: 6)]),
    ]
}
