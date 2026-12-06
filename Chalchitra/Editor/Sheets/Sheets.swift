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

// MARK: Script to Video

struct ScriptToVideoSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var script = ""
    @State private var voices: [VoiceOption] = []
    @State private var voice: VoiceOption?
    @State private var aspect: AspectPreset = .portrait9x16
    @State private var style: CaptionStyleID = .boldPop
    @State private var useMedia = true

    var body: some View {
        SheetFrame(title: l10n.t("tool.script"), primary: l10n.t("common.create"), primaryAction: create) {
            TextEditor(text: $script).font(.body).frame(height: 220)
                .overlay(alignment: .topLeading) {
                    if script.isEmpty { Text(l10n.t("script.placeholder")).foregroundStyle(.secondary).padding(6).allowsHitTesting(false) }
                }
            Picker(l10n.t("common.voice"), selection: $voice) {
                ForEach(voices) { Text("\($0.name) (\($0.languageCode))").tag(Optional($0)) }
            }
            Picker(l10n.t("common.aspect"), selection: $aspect) { ForEach(AspectPreset.allCases) { Text($0.label).tag($0) } }
            Picker(l10n.t("common.style"), selection: $style) { ForEach(CaptionStyleID.allCases) { Text(l10n.t("caption.style.\($0.rawValue)")).tag($0) } }
            Toggle("Use images/videos from the Media panel as scenes", isOn: $useMedia)
        }
        .task { await loadVoices() }
    }

    private func loadVoices() async {
        var list = (try? await SystemVoiceProvider().voices()) ?? []
        if let key = Keychain.get("googleTTS"), !key.isEmpty { list = ((try? await GoogleTTSProvider(apiKey: key).voices()) ?? []) + list }
        voices = list
        let wantsBangla = script.unicodeScalars.contains { (0x0980...0x09FF).contains($0.value) } || l10n.language == .bn
        voice = list.first { $0.languageCode.hasPrefix(wantsBangla ? "bn" : "en") } ?? list.first
    }

    private func create() {
        guard let voice, !script.isEmpty else { return }
        let provider = state.voiceProvider(forLanguage: voice.languageCode)
        let req = ScriptToVideoRequest(script: script, voice: voice, provider: provider, aspect: aspect,
                                       visuals: useMedia ? state.project.media.filter { $0.kind != .audio } : [], captionStyle: style)
        state.run(l10n.t("common.working")) {
            let p = try await ScriptToVideoEngine.build(req) { _ in }
            await MainActor.run { state.edit { $0 = p } }
        }
    }
}

// MARK: Auto Caption

struct AutoCaptionSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var language: CaptionLanguage = .bangla
    @State private var sourceID: UUID?

    var sources: [MediaItem] { state.project.media.filter { $0.kind != .image } }

    var body: some View {
        SheetFrame(title: l10n.t("tool.caption"), primary: l10n.t("caption.generate"), primaryAction: generate) {
            Picker("Audio source", selection: $sourceID) {
                ForEach(sources) { Text($0.name).tag(Optional($0.id)) }
            }
            Picker(l10n.t("common.language"), selection: $language) {
                Text("বাংলা").tag(CaptionLanguage.bangla); Text("English").tag(CaptionLanguage.english); Text("Auto").tag(CaptionLanguage.auto)
            }.pickerStyle(.segmented)
            Text(l10n.t("common.style")).font(.headline)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 5)) {
                ForEach(CaptionStyleID.allCases) { id in
                    let s = CaptionStyle.style(id)
                    Button { state.edit { $0.captionStyle = id } } label: {
                        Text(l10n.t(s.titleKey)).font(.caption.bold())
                            .foregroundStyle(Color(nsColor: s.activeColor.nsColor))
                            .frame(maxWidth: .infinity, minHeight: 44)
                            .background(Color(nsColor: (s.boxColor ?? RGBA(r: 0.15, g: 0.15, b: 0.15)).nsColor), in: RoundedRectangle(cornerRadius: 8))
                            .overlay(RoundedRectangle(cornerRadius: 8).stroke(state.project.captionStyle == id ? Color.accentColor : .clear, lineWidth: 2))
                    }.buttonStyle(.plain)
                }
            }
            HStack {
                Spacer()
                Button(l10n.t("caption.exportSRT")) { exportSRT() }.disabled(state.project.captions.isEmpty)
            }
        }
        .onAppear { sourceID = sourceID ?? sources.first?.id }
    }

    private func generate() {
        guard let item = sources.first(where: { $0.id == sourceID }) else { return }
        let offset = state.project.tracks.flatMap(\.clips).first { if case .media(item.id) = $0.content { return true }; return false }?.start ?? 0
        let lang = language
        state.run(l10n.t("common.working")) {
            let words = try await WhisperTranscriber().transcribeWords(audioURL: item.url, language: lang) { _ in }
                .map { CaptionWord(text: $0.text, start: $0.start + offset, end: $0.end + offset) }
            await MainActor.run {
                let maxWords = CaptionStyle.style(state.project.captionStyle).maxWordsPerLine
                state.edit { $0.captions = CaptionChunker.cues(from: words, maxWords: maxWords) }
            }
        }
    }

    private func exportSRT() {
        let url = state.downloadsURL.appendingPathComponent("\(state.project.name).srt")
        try? SRT.export(state.project.captions).write(to: url, atomically: true, encoding: .utf8)
        NSWorkspace.shared.activateFileViewerSelecting([url])
    }
}

// MARK: AI Voice

struct VoiceSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var text = ""
    @State private var voices: [VoiceOption] = []
    @State private var voice: VoiceOption?
    @State private var rate = 1.0
    @State private var alsoCaption = true

    var body: some View {
        SheetFrame(title: l10n.t("tool.voice"), primary: l10n.t("voice.generate"), primaryAction: generate) {
            TextEditor(text: $text).frame(height: 160)
            Picker(l10n.t("common.voice"), selection: $voice) { ForEach(voices) { Text("\($0.name) (\($0.languageCode))").tag(Optional($0)) } }
            HStack { Text("Speed"); Slider(value: $rate, in: 0.6...1.6) }
            Toggle("Create captions (voice-over → SRT)", isOn: $alsoCaption)
            if Keychain.get("googleTTS") == nil {
                Text("Add a Google TTS key in Settings for natural Bangla voices.").font(.caption).foregroundStyle(.secondary)
            }
        }
        .task {
            var list = (try? await SystemVoiceProvider().voices()) ?? []
            if let key = Keychain.get("googleTTS"), !key.isEmpty { list = ((try? await GoogleTTSProvider(apiKey: key).voices()) ?? []) + list }
            voices = list; voice = list.first
        }
    }

    private func generate() {
        guard let voice, !text.isEmpty else { return }
        let provider = state.voiceProvider(forLanguage: voice.languageCode)
        let start = state.playhead, rate = rate, text = text, caption = alsoCaption
        state.run(l10n.t("common.working")) {
            let url = try await provider.synthesize(text, voice: voice, rate: rate)
            let dur = try await AVURLAsset(url: url).load(.duration).seconds
            await MainActor.run {
                let item = MediaItem(url: url, kind: .audio, duration: dur)
                state.edit { p in
                    p.media.append(item)
                    p.tracks[2].clips.append(Clip(content: .media(item.id), start: start, duration: dur))
                    if caption {
                        let words = ScriptToVideoEngine.estimateWordTimings(text, start: start, duration: dur)
                        p.captions += CaptionChunker.cues(from: words, maxWords: CaptionStyle.style(p.captionStyle).maxWordsPerLine)
                    }
                }
            }
        }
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
            HStack { ForEach(SoundEffect.allCases) { s in Button(s.rawValue) { state.addSoundEffect(s) } } }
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
            Picker(l10n.t("common.style"), selection: $style) { ForEach(VisualizerLayer.Style.allCases, id: \.self) { Text($0.rawValue).tag($0) } }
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
                var p = Project(); p.aspect = aspect; p.name = audioURL.deletingPathExtension().lastPathComponent
                let img = MediaItem(url: imageURL, kind: .image, duration: dur)
                let aud = MediaItem(url: audioURL, kind: .audio, duration: dur)
                p.media = [img, aud]
                var bg = Clip(content: .media(img.id), start: 0, duration: dur)
                bg.keyframes = [Keyframe(time: 0, transform: Transform(scale: 1)), Keyframe(time: dur, transform: Transform(scale: 1.15), easing: .linear)]
                p.tracks[0].clips = [bg]
                p.tracks[1].clips = [Clip(content: .visualizer(VisualizerLayer(audioID: aud.id, style: style)), start: 0, duration: dur)]
                p.tracks[2].clips = [Clip(content: .media(aud.id), start: 0, duration: dur, fadeIn: 1, fadeOut: 2)]
                state.audioLevels[aud.id] = levels
                state.edit { $0 = p }
            }
        }
    }
}

// MARK: Export

struct ExportSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var aspect: AspectPreset = .landscape16x9
    @State private var quality: ExportQuality = .h264
    @State private var progress: Double = 0
    @State private var frameFormat: Exporter.ImageFormat = .png

    var body: some View {
        SheetFrame(title: l10n.t("tool.export")) {
            Picker(l10n.t("common.aspect"), selection: $aspect) {
                Text("16:9 (YouTube)").tag(AspectPreset.landscape16x9); Text("9:16 (Reels/Shorts)").tag(AspectPreset.portrait9x16)
                Text("1:1").tag(AspectPreset.square1x1); Text("4:5").tag(AspectPreset.portrait4x5)
            }.pickerStyle(.segmented)
            Picker("Codec", selection: $quality) { ForEach(ExportQuality.allCases) { Text($0.rawValue).tag($0) } }.pickerStyle(.segmented)
            if progress > 0 { ProgressView(value: progress) }
            HStack {
                Button(l10n.t("export.video")) { exportVideo() }.buttonStyle(.borderedProminent)
                Spacer()
                Picker("", selection: $frameFormat) { Text("PNG").tag(Exporter.ImageFormat.png); Text("JPG").tag(Exporter.ImageFormat.jpg) }.frame(width: 100)
                Button(l10n.t("tool.frame")) { exportFrame() }
            }
        }
        .onAppear { aspect = state.project.aspect }
    }

    private func exportVideo() {
        let url = state.downloadsURL.appendingPathComponent("\(state.project.name)-\(aspect.label.replacingOccurrences(of: ":", with: "x")).mp4")
        let project = state.project, levels = state.audioLevels, aspect = aspect, quality = quality
        state.run(l10n.t("common.working")) {
            try await Exporter.exportVideo(project, aspect: aspect, quality: quality, to: url, audioLevels: levels) { p in
                Task { @MainActor in progress = p }
            }
            await MainActor.run { NSWorkspace.shared.activateFileViewerSelecting([url]) }
        }
    }

    private func exportFrame() {
        let url = state.downloadsURL.appendingPathComponent("\(state.project.name)-frame-\(Int(state.playhead * 1000)).\(frameFormat.rawValue)")
        let project = state.project, t = state.playhead, levels = state.audioLevels, f = frameFormat
        state.run(l10n.t("common.working")) {
            try await Exporter.exportFrame(project, at: t, format: f, to: url, audioLevels: levels)
            await MainActor.run { NSWorkspace.shared.activateFileViewerSelecting([url]) }
        }
    }
}

// MARK: Settings

struct SettingsView: View {
    @EnvironmentObject var l10n: L10n
    @State private var googleKey = Keychain.get("googleTTS") ?? ""

    var body: some View {
        Form {
            Picker(l10n.t("common.language"), selection: $l10n.languageRaw) { Text("English").tag("en"); Text("বাংলা").tag("bn") }
            SecureField(l10n.t("voice.apiKey"), text: $googleKey)
                .onSubmit { Keychain.set(googleKey, for: "googleTTS") }
            Button("Save key") { Keychain.set(googleKey, for: "googleTTS") }
            Text("Captions run on-device with Whisper. The first run downloads the model (~600 MB).").font(.caption).foregroundStyle(.secondary)
        }.padding(20).frame(width: 460)
    }
}
