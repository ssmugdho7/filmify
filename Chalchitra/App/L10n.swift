import SwiftUI

enum AppLanguage: String, CaseIterable, Identifiable { case en, bn; var id: String { rawValue } }

/// Runtime-switchable UI strings (English / বাংলা). Switching does not require a restart.
final class L10n: ObservableObject {
    static let shared = L10n()
    @AppStorage("appLanguage") var languageRaw = AppLanguage.en.rawValue { willSet { objectWillChange.send() } }
    var language: AppLanguage { AppLanguage(rawValue: languageRaw) ?? .en }

    func t(_ key: String) -> String {
        guard let pair = Self.strings[key] else { return key }
        return language == .bn ? pair.1 : pair.0
    }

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
        "export.video": ("Export video", "ভিডিও এক্সপোর্ট"), "export.done": ("Saved to Downloads", "ডাউনলোডসে সেভ হয়েছে"),
        "template.hook3tips": ("3 Tips Hook", "৩ টিপস হুক"), "template.beforeAfter": ("Before / After", "আগে / পরে"),
        "template.quote": ("Quote", "উক্তি"), "template.product": ("Product Promo", "প্রোডাক্ট প্রোমো"),
        "sfx.title": ("Sound effects", "সাউন্ড ইফেক্ট"),
        "settings.title": ("Settings", "সেটিংস"),
    ]
}

extension View {
    func l(_ key: String) -> String { L10n.shared.t(key) }
}
