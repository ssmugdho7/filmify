import SwiftUI
import AVFoundation
import ScreenCaptureKit
import UniformTypeIdentifiers

struct SheetFrame<Content: View>: View {
    @Environment(\.dismiss) var dismiss
    @EnvironmentObject var l10n: L10n
    var title: String
    var primary: String?
    var primaryAction: (() -> Void)?
    @ViewBuilder var content: Content

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(title).font(.title2.bold())
            content
            HStack {
                Spacer()
                Button(l10n.t("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
                if let primary, let primaryAction {
                    Button(primary) { primaryAction(); dismiss() }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
                }
            }
        }.padding(20).frame(width: 560)
    }
}

// MARK: Reels

struct ReelsSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss

    var body: some View {
        SheetFrame(title: l10n.t("tool.reels")) {
            LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible())]) {
                ForEach(ReelsTemplate.all) { t in
                    Button { state.edit { $0 = t.make() }; dismiss() } label: {
                        VStack {
                            RoundedRectangle(cornerRadius: 10).fill(LinearGradient(colors: [.purple, .orange], startPoint: .top, endPoint: .bottom))
                                .aspectRatio(9 / 16, contentMode: .fit).frame(height: 140)
                                .overlay(Image(systemName: "play.rectangle.fill").font(.largeTitle).foregroundStyle(.white))
                            Text(l10n.t(t.titleKey))
                        }
                    }.buttonStyle(.plain)
                }
            }
            Text(l10n.t("sfx.title")).font(.headline)
            HStack { ForEach(SoundEffect.allCases) { s in Button(l10n.name("sfx", s.rawValue)) { state.addSoundEffect(s) } } }
        }
    }
}

// MARK: Music Video

struct MusicVideoSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var imageURL: URL?
    @State private var audioURL: URL?
    @State private var style: VisualizerLayer.Style = .bars
    @State private var aspect: AspectPreset = .landscape16x9

    var body: some View {
        SheetFrame(title: l10n.t("tool.music"), primary: l10n.t("common.create"), primaryAction: create) {
            HStack { Button(l10n.t("music.pickImage")) { imageURL = pick([.image]) }; Text(imageURL?.lastPathComponent ?? "—") }
            HStack { Button(l10n.t("music.pickAudio")) { audioURL = pick([.audio]) }; Text(audioURL?.lastPathComponent ?? "—") }
            Picker(l10n.t("common.style"), selection: $style) { ForEach(VisualizerLayer.Style.allCases, id: \.self) { Text(l10n.name("viz", $0.rawValue)).tag($0) } }
                .pickerStyle(.segmented)
            Picker(l10n.t("common.aspect"), selection: $aspect) { ForEach(AspectPreset.allCases) { Text($0.label).tag($0) } }
        }
    }

    private func pick(_ types: [UTType]) -> URL? {
        let p = NSOpenPanel(); p.allowedContentTypes = types
        return p.runModal() == .OK ? p.url : nil
    }

    private func create() {
        guard let imageURL, let audioURL else { return }
        let style = style, aspect = aspect
        state.run(l10n.t("common.working")) {
            let dur = try await AVURLAsset(url: audioURL).load(.duration).seconds
            let levels = try await AudioLevels.analyze(url: audioURL)
            await MainActor.run {
                let (p, aud) = MusicVideo.project(image: imageURL, audio: audioURL, duration: dur, style: style, aspect: aspect)
                state.audioLevels[aud.id] = levels
                state.edit { $0 = p }
            }
        }
    }
}


enum MusicVideo {
    /// Photo with a slow zoom, an audio visualizer on top, and the song with fades.
    static func project(image imageURL: URL, audio audioURL: URL, duration dur: Double,
                        style: VisualizerLayer.Style, aspect: AspectPreset) -> (Project, MediaItem) {
        var p = Project(); p.aspect = aspect; p.name = audioURL.deletingPathExtension().lastPathComponent
        let img = MediaItem(url: imageURL, kind: .image, duration: dur)
        let aud = MediaItem(url: audioURL, kind: .audio, duration: dur)
        p.media = [img, aud]
        var bg = Clip(content: .media(img.id), start: 0, duration: dur)
        bg.keyframes = [Keyframe(time: 0, transform: Transform(scale: 1)), Keyframe(time: dur, transform: Transform(scale: 1.15), easing: .linear)]
        p.tracks[0].clips = [bg]
        p.tracks[1].clips = [Clip(content: .visualizer(VisualizerLayer(audioID: aud.id, style: style)), start: 0, duration: dur)]
        p.tracks[2].clips = [Clip(content: .media(aud.id), start: 0, duration: dur, fadeIn: 1, fadeOut: 2)]
        return (p, aud)
    }
}
