import AppKit
import CoreText

/// Fonts bundled with the app (shared/assets/fonts, all SIL Open Font License) plus a few good Mac system fonts.
/// Registered for this process at launch, so they work in preview, export and tests without installing them.
enum FontLibrary {
    /// PostScript names offered in pickers, best Bangla coverage first.
    static let featured = [
        "HindSiliguri-Bold", "HindSiliguri-Regular", "HindSiliguri-SemiBold",
        "NotoSansBengali-Bold", "NotoSansBengali-Regular", "NotoSerifBengali-Bold",
        "BalooDa2-ExtraBold", "BalooDa2-Medium", "AnekBangla-Medium_Bold", "AnekBangla-Medium_Regular",
        "TiroBangla-Regular", "Galada-Regular",
        "Poppins-Bold", "Poppins-Regular", "Montserrat-Bold", "Montserrat-Regular", "BebasNeue-Regular", "Anton-Regular",
        // System fonts every Mac has
        "Avenir-Heavy", "HelveticaNeue-Bold", "Futura-Bold", "Georgia-Bold", "KohinoorBangla-Semibold",
    ]

    /// Older projects use family-style names; map them to bundled faces.
    static let aliases = [
        "Hind Siliguri": "HindSiliguri-Regular", "Hind Siliguri Bold": "HindSiliguri-Bold",
        "Hind Siliguri SemiBold": "HindSiliguri-SemiBold",
    ]

    private static var registered = false
    private static let lock = NSLock()

    /// Where the font files are: inside the .app, or the repo's Assets/Fonts when running tests or `swift run`.
    static var folder: URL? {
        if let r = Bundle.main.resourceURL?.appendingPathComponent("Fonts"), FileManager.default.fileExists(atPath: r.path) { return r }
        let repo = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
            .deletingLastPathComponent().deletingLastPathComponent().appendingPathComponent("shared/assets/fonts")
        return FileManager.default.fileExists(atPath: repo.path) ? repo : nil
    }

    static func registerBundledFonts() {
        lock.lock(); defer { lock.unlock() }
        guard !registered else { return }
        registered = true
        guard let folder, let files = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: nil) else { return }
        let urls = files.compactMap { $0 as? URL }.filter { ["ttf", "otf"].contains($0.pathExtension.lowercased()) }
        guard !urls.isEmpty else { return }
        CTFontManagerRegisterFontURLs(urls as CFArray, .process, true, nil)
    }

    static func font(_ name: String, size: Double) -> NSFont? {
        registerBundledFonts()
        let resolved = aliases[name] ?? name
        return NSFont(name: resolved, size: size) ?? NSFont(name: name, size: size)
    }

    static func isAvailable(_ name: String) -> Bool { font(name, size: 12) != nil }

    static func choices(including current: String) -> [String] {
        var list = featured.filter(isAvailable)
        if !list.contains(current) { list.insert(current, at: 0) }
        return list
    }

    static func displayName(_ name: String) -> String {
        font(name, size: 12)?.displayName ?? name
    }
}
