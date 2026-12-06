import SwiftUI
import UniformTypeIdentifiers
import AVFoundation

struct MediaPanel: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n

    var body: some View {
        VStack(alignment: .leading, spacing: 0) {
            HStack {
                Text(l10n.t("panel.media")).font(.headline)
                Spacer()
                Button(l10n.t("panel.import")) { pick() }
            }.padding(10)
            List {
                ForEach(state.project.media) { item in
                    MediaRow(item: item)
                        .onTapGesture(count: 2) { state.addToTimeline(item) }
                        .draggable(item.id.uuidString)
                }
                Section(l10n.t("sfx.title")) {
                    ForEach(SoundEffect.allCases) { sfx in
                        Label(sfx.rawValue.capitalized, systemImage: "speaker.wave.2")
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
