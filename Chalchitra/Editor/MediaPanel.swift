import SwiftUI
import UniformTypeIdentifiers
import AVFoundation

struct MediaPanel: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var tab = 0

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            Picker("", selection: $tab) {
                Text(l10n.t("panel.media")).tag(0); Text(l10n.t("panel.textGallery")).tag(1)
            }.pickerStyle(.segmented).labelsHidden().padding([.horizontal, .top], 10)
            if tab == 1 { TextGallery() } else { mediaList }
        }
    }

    private var mediaList: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(l10n.t("panel.media")).font(.headline)
                Spacer()
                Button(l10n.t("panel.import")) { pick() }
            }.padding(10)
            List {
                ForEach(state.project.media.filter { $0.hiddenFromBin != true }) { item in
                    MediaRow(item: item)
                        .onTapGesture(count: 2) { state.addToTimeline(item) }
                        .draggable(item.id.uuidString)
                }
                Section(l10n.t("sfx.title")) {
                    ForEach(SoundEffect.allCases) { sfx in
                        Label(l10n.name("sfx", sfx.rawValue), systemImage: "speaker.wave.2")
                            .onTapGesture(count: 2) { state.addSoundEffect(sfx) }
                    }
                }
            }
        }
        .dropDestination(for: URL.self) { urls, _ in
            Task { await state.importMedia(urls: urls) }; return true
        }
    }

    private func pick() {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = true
        panel.allowedContentTypes = [.movie, .image, .audio]
        if panel.runModal() == .OK { Task { await state.importMedia(urls: panel.urls) } }
    }
}

struct MediaRow: View {
    var item: MediaItem
    @State private var thumb: NSImage?

    var body: some View {
        HStack {
            Group {
                if let thumb { Image(nsImage: thumb).resizable().scaledToFill() }
                else { Image(systemName: icon).foregroundStyle(.secondary) }
            }.frame(width: 48, height: 32).clipped().background(Color.black.opacity(0.2)).cornerRadius(4)
            VStack(alignment: .leading) {
                Text(item.name).lineLimit(1).font(.callout)
                Text(String(format: "%.1fs", item.duration)).font(.caption).foregroundStyle(.secondary)
            }
        }
        .task { thumb = await makeThumb() }
    }

    private var icon: String { item.kind == .audio ? "music.note" : item.kind == .image ? "photo" : "film" }

    private func makeThumb() async -> NSImage? {
        switch item.kind {
        case .image: return NSImage(contentsOf: item.url)
        case .video:
            let gen = AVAssetImageGenerator(asset: AVURLAsset(url: item.url))
            gen.appliesPreferredTrackTransform = true
            gen.maximumSize = CGSize(width: 160, height: 100)
            guard let (cg, _) = try? await gen.image(at: CMTime(seconds: 0.5, preferredTimescale: 600)) else { return nil }
            return NSImage(cgImage: cg, size: .zero)
        case .audio: return nil
        }
    }
}


/// Styled, animated text presets. Drag one onto the preview or the timeline, or double-click to add it at the playhead.
struct TextGallery: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @ObservedObject var brand = BrandKitStore.shared

    var body: some View {
        ScrollView {
            Text(l10n.t("gallery.hint")).font(.caption).foregroundStyle(.secondary).padding(.horizontal, 10)
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                ForEach(TextPreset.all) { p in
                    TextPresetTile(preset: p, bangla: l10n.language == .bn, brand: brand.kit)
                        .onTapGesture(count: 2) { state.addTextPreset(p) }
                        .draggable(p.dragID) {
                            TextPresetTile(preset: p, bangla: l10n.language == .bn, brand: brand.kit).frame(width: 120)
                        }
                        .help(l10n.name("anim", p.animation.rawValue))
                }
            }.padding(10)
        }
    }
}

struct TextPresetTile: View {
    let preset: TextPreset
    let bangla: Bool
    let brand: BrandKit
    @State private var image: NSImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 8).fill(LinearGradient(colors: [Color(white: 0.22), Color(white: 0.1)], startPoint: .top, endPoint: .bottom))
            if let image { Image(nsImage: image).resizable().scaledToFit().padding(8) }
        }
        .aspectRatio(16 / 10, contentMode: .fit)
        .task(id: "\(preset.id)-\(bangla)-\(brand.headingFont)-\(brand.colors)") { image = render() }
    }

    private func render() -> NSImage? {
        let l = preset.layer(bangla: bangla, brand: brand)
        let ci = TextRasterizer.image(l.text, font: l.fontName, size: l.fontSize, color: l.color, stroke: l.stroke,
                                      strokeWidth: l.strokeWidth, box: l.background, maxWidth: 1400)
        guard !ci.extent.isEmpty, let cg = CIContext().createCGImage(ci, from: ci.extent) else { return nil }
        return NSImage(cgImage: cg, size: ci.extent.size)
    }
}
