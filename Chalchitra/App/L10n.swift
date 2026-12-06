import SwiftUI

enum AppLanguage: String, CaseIterable, Identifiable { case en, bn; var id: String { rawValue } }

/// Runtime-switchable UI strings (English / বাংলা). Switching does not require a restart.
final class L10n: ObservableObject {
    static let shared = L10n()
    @AppStorage("appLanguage") var languageRaw = AppLanguage.en.rawValue { willSet { objectWillChange.send() } }
    var language: AppLanguage { AppLanguage(rawValue: languageRaw) ?? .en }

    func t(_ key: String) -> String {
        guard let pair = Self.strings[key] ?? Self.extra[key] else { return key }
        return language == .bn ? pair.1 : pair.0
    }

    /// Display name of an enum case, e.g. name("transition", "zoomBlur"). Falls back to a readable form of the raw value.
    func name(_ prefix: String, _ raw: String) -> String {
        let key = "\(prefix).\(raw)"
        if Self.strings[key] != nil || Self.extra[key] != nil { return t(key) }
        return raw.replacingOccurrences(of: "([a-z])([A-Z0-9])", with: "$1 $2", options: .regularExpression).capitalized
    }

    /// printf-style formatting of a translated string.
    func f(_ key: String, _ args: CVarArg...) -> String { String(format: t(key), arguments: args) }

    static let strings: [String: (String, String)] = [
        "app.name": ("Chalchitra Studio", "চলচ্চিত্র স্টুডিও"),
        "menu.new": ("New Project", "নতুন প্রজেক্ট"), "menu.open": ("Open…", "খুলুন…"), "menu.save": ("Save", "সেভ"),
        "tool.script": ("Script to Video", "স্ক্রিপ্ট থেকে ভিডিও"),
        "tool.caption": ("Auto Caption", "অটো ক্যাপশন"),
        "tool.voice": ("AI Voice", "এআই ভয়েস"),
        "tool.record": ("Screen Record", "স্ক্রিন রেকর্ড"),
        "tool.text": ("Text", "টেক্সট"),
        "tool.reels": ("Reels Pack", "রিলস প্যাক"),
        "tool.music": ("Music Video", "মিউজিক ভিডিও"),
        "tool.shapes": ("Shapes", "শেপ"),
        "tool.carousel": ("3D Carousel", "থ্রিডি ক্যারোসেল"),
        "tool.export": ("Export", "এক্সপোর্ট"),
        "tool.frame": ("Export Frame", "ফ্রেম এক্সপোর্ট"),
        "panel.media": ("Media", "মিডিয়া"), "panel.import": ("Import", "ইমপোর্ট"),
        "panel.inspector": ("Inspector", "ইন্সপেক্টর"), "panel.nothing": ("Select a clip", "একটি ক্লিপ বাছুন"),
        "insp.position": ("Position", "অবস্থান"), "insp.scale": ("Scale", "স্কেল"), "insp.rotation": ("Rotation", "ঘূর্ণন"),
        "insp.opacity": ("Opacity", "অস্বচ্ছতা"), "insp.speed": ("Speed", "গতি"), "insp.volume": ("Volume", "ভলিউম"),
        "insp.fadeIn": ("Fade in", "ফেড ইন"), "insp.fadeOut": ("Fade out", "ফেড আউট"),
        "insp.keyframe": ("Add keyframe", "কিফ্রেম যোগ"), "insp.greenScreen": ("Green screen", "গ্রিন স্ক্রিন"),
        "insp.color": ("Color", "রং"), "insp.brightness": ("Brightness", "উজ্জ্বলতা"), "insp.contrast": ("Contrast", "কনট্রাস্ট"),
        "insp.saturation": ("Saturation", "স্যাচুরেশন"), "insp.transition": ("Transition", "ট্রানজিশন"),
        "insp.text": ("Text", "লেখা"), "insp.animation": ("Animation", "অ্যানিমেশন"), "insp.cursor": ("Cursor effects", "কার্সর ইফেক্ট"),
        "common.cancel": ("Cancel", "বাতিল"), "common.create": ("Create", "তৈরি করুন"), "common.close": ("Close", "বন্ধ"),
        "common.language": ("Language", "ভাষা"), "common.style": ("Style", "স্টাইল"), "common.voice": ("Voice", "ভয়েস"),
        "common.aspect": ("Canvas", "ক্যানভাস"), "common.working": ("Working…", "কাজ চলছে…"),
        "script.placeholder": ("Write or paste your script. Blank lines start a new scene.", "আপনার স্ক্রিপ্ট লিখুন। ফাঁকা লাইনে নতুন দৃশ্য শুরু হবে।"),
        "caption.generate": ("Generate captions", "ক্যাপশন তৈরি করুন"), "caption.exportSRT": ("Export SRT", "SRT এক্সপোর্ট"),
        "caption.style.clean": ("Clean", "ক্লিন"), "caption.style.boldPop": ("Bold Pop", "বোল্ড পপ"),
        "caption.style.karaoke": ("Karaoke", "কারাওকে"), "caption.style.boxed": ("Boxed", "বক্স"),
        "caption.style.neon": ("Neon", "নিয়ন"), "caption.style.outline": ("Outline", "আউটলাইন"),
        "caption.style.typewriter": ("Typewriter", "টাইপরাইটার"), "caption.style.bounce": ("Bounce", "বাউন্স"),
        "caption.style.gradientBar": ("Color Bar", "কালার বার"), "caption.style.minimalLower": ("Minimal", "মিনিমাল"),
        "record.start": ("Start recording", "রেকর্ড শুরু"), "record.stop": ("Stop", "থামুন"),
        "record.mic": ("Microphone", "মাইক্রোফোন"), "record.system": ("System audio", "সিস্টেম অডিও"),
        "record.display": ("Full screen", "পুরো স্ক্রিন"), "record.window": ("Window", "উইন্ডো"),
        "voice.generate": ("Generate voice-over", "ভয়েস ওভার তৈরি"), "voice.apiKey": ("Google TTS API key", "গুগল TTS API কী"),
        "music.pickImage": ("Pick image", "ছবি বাছুন"), "music.pickAudio": ("Pick music", "মিউজিক বাছুন"),
        "export.video": ("Export video", "ভিডিও এক্সপোর্ট"), "export.done": ("Exported files", "এক্সপোর্ট করা ফাইল"),
        "template.hook3tips": ("3 Tips Hook", "৩ টিপস হুক"), "template.beforeAfter": ("Before / After", "আগে / পরে"),
        "template.quote": ("Quote", "উক্তি"), "template.product": ("Product Promo", "প্রোডাক্ট প্রোমো"),
        "sfx.title": ("Sound effects", "সাউন্ড ইফেক্ট"),
        "settings.title": ("Settings", "সেটিংস"),
        "ai.engine": ("Engine", "ইঞ্জিন"), "ai.builtinVoices": ("Mac voices (free)", "ম্যাক ভয়েস (ফ্রি)"),
        "ai.onDeviceWhisper": ("On-device Whisper (free)", "অন-ডিভাইস Whisper (ফ্রি)"), "ai.none": ("None", "কিছু না"),
        "ai.addKeysHint": ("Add ElevenLabs, OpenAI or Google keys in Settings › AI Providers for more voices.", "আরও ভয়েসের জন্য সেটিংস › এআই প্রোভাইডারে ElevenLabs, OpenAI বা Google কী যোগ করুন।"),
        "ai.writeScript": ("Write the script with AI", "এআই দিয়ে স্ক্রিপ্ট লিখুন"), "ai.topic": ("Topic or idea", "বিষয় বা আইডিয়া"),
        "ai.write": ("Generate", "তৈরি করুন"), "ai.titles": ("Titles, description & hashtags", "টাইটেল, বিবরণ ও হ্যাশট্যাগ"),
        "ai.cap.voice": ("Voice", "ভয়েস"), "ai.cap.transcription": ("Captions", "ক্যাপশন"), "ai.cap.text": ("Writing", "লেখা"),
        "script.useMedia": ("Use images/videos from the Media panel as scenes", "মিডিয়া প্যানেলের ছবি/ভিডিও দৃশ্য হিসেবে ব্যবহার করুন"),
        "caption.source": ("Audio source", "অডিও উৎস"), "caption.translateBn": ("Translate to বাংলা", "বাংলায় অনুবাদ"),
        "caption.translateEn": ("Translate to English", "ইংরেজিতে অনুবাদ"),
        "voice.alsoCaption": ("Also add captions", "ক্যাপশনও যোগ করুন"),
        "export.pickPlatforms": ("Pick one or more platforms. Each gets its own correctly sized file.", "এক বা একাধিক প্ল্যাটফর্ম বাছুন। প্রতিটির জন্য সঠিক সাইজের আলাদা ফাইল তৈরি হবে।"),
        "export.reframe": ("Different shape", "ভিন্ন আকার"),
        "reframe.blurFill": ("Blur background", "ঝাপসা ব্যাকগ্রাউন্ড"), "reframe.fit": ("Black bars", "কালো বার"), "reframe.fill": ("Crop to fill", "ক্রপ করে ভরাট"),
        "export.tooLong": ("video is %ds, platform limit is %ds", "ভিডিও %d সেকেন্ড, প্ল্যাটফর্মের সীমা %d সেকেন্ড"),
        "export.cancelled": ("Export cancelled.", "এক্সপোর্ট বাতিল করা হয়েছে।"),
        "settings.general": ("General", "সাধারণ"), "settings.ai": ("AI Providers", "এআই প্রোভাইডার"),
        "settings.providers": ("Providers", "প্রোভাইডার"), "settings.defaults": ("Use for", "কোন কাজে"),
        "settings.apiKey": ("API key", "API কী"), "settings.optional": ("Optional", "ঐচ্ছিক"),
        "settings.save": ("Save", "সেভ"), "settings.test": ("Test key", "কী পরীক্ষা"), "settings.remove": ("Remove", "মুছুন"),
        "settings.getKey": ("Get a key", "কী নিন"), "settings.advanced": ("Models & endpoint", "মডেল ও এন্ডপয়েন্ট"),
        "settings.fetchModels": ("Fetch available models", "মডেল তালিকা আনুন"), "settings.saved": ("Saved to Keychain", "কীচেইনে সেভ হয়েছে"),
        "settings.keyWorks": ("Key works", "কী কাজ করছে"),
        "settings.privacy": ("API keys are stored in your Mac's Keychain and only sent to the provider you chose. Media is uploaded only when you use a cloud engine.", "API কী আপনার ম্যাকের কীচেইনে থাকে এবং শুধু আপনার বাছাই করা প্রোভাইডারে পাঠানো হয়। ক্লাউড ইঞ্জিন ব্যবহার করলেই কেবল মিডিয়া আপলোড হয়।"),
    ]
}

extension View {
    func l(_ key: String) -> String { L10n.shared.t(key) }
}
