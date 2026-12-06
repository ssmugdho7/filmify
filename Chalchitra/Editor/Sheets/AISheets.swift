import SwiftUI
import AVFoundation

/// Picks an engine (built-in Mac voices or any provider with a key) and one of its voices.
struct VoicePicker: View {
    @EnvironmentObject var l10n: L10n
    @ObservedObject var store = AIProviderStore.shared
    @Binding var provider: ProviderID?
    @Binding var voice: VoiceOption?
    var preferBangla: Bool
    @State private var voices: [VoiceOption] = []
    @State private var error: String?

    var body: some View {
        VStack(alignment: .leading) {
            Picker(l10n.t("ai.engine"), selection: $provider) {
                Text(l10n.t("ai.builtinVoices")).tag(ProviderID?.none)
                ForEach(store.readyProviders(for: .voice)) { Text($0.displayName).tag(Optional($0)) }
            }
            Picker(l10n.t("common.voice"), selection: $voice) {
                ForEach(voices) { Text("\($0.name) (\($0.languageCode))").tag(Optional($0)) }
            }
            if let error { Text(error).font(.caption).foregroundStyle(.red) }
            if store.readyProviders(for: .voice).isEmpty {
                Text(l10n.t("ai.addKeysHint")).font(.caption).foregroundStyle(.secondary)
            }
        }
        .task(id: provider) { await load() }
    }

    private func load() async {
        error = nil
        do {
            let list = try await store.voiceProvider(provider).voices()
            voices = list
            voice = list.first { $0.languageCode.hasPrefix(preferBangla ? "bn" : "en") } ?? list.first
        } catch { self.error = error.localizedDescription; voices = [] }
    }
}

// MARK: Script to Video

struct ScriptToVideoSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @ObservedObject var store = AIProviderStore.shared
    @State private var script = ""
    @State private var provider: ProviderID? = AIProviderStore.shared.routing.voice
    @State private var voice: VoiceOption?
    @State private var aspect: AspectPreset = .portrait9x16
    @State private var style: CaptionStyleID = .boldPop
    @State private var useMedia = true
    // AI writer
    @State private var topic = ""
    @State private var seconds = 45
    @State private var tone: AIWriter.Tone = .educational
    @State private var writing = false
    @State private var writeError: String?

    var body: some View {
        SheetFrame(title: l10n.t("tool.script"), primary: l10n.t("common.create"), primaryAction: create) {
            if store.textModel() != nil {
                GroupBox(l10n.t("ai.writeScript")) {
                    VStack(alignment: .leading) {
                        TextField(l10n.t("ai.topic"), text: $topic)
                        HStack {
                            Stepper("\(seconds)s", value: $seconds, in: 15...600, step: 15)
                            Picker("", selection: $tone) { ForEach(AIWriter.Tone.allCases) { Text(l10n.name("tone", $0.rawValue)).tag($0) } }.frame(width: 160)
                            Spacer()
                            Button(writing ? l10n.t("common.working") : l10n.t("ai.write")) { write() }.disabled(topic.isEmpty || writing)
                        }
                        if let writeError { Text(writeError).font(.caption).foregroundStyle(.red) }
                    }
                }
            }
            TextEditor(text: $script).font(.body).frame(height: 200)
                .overlay(alignment: .topLeading) {
                    if script.isEmpty { Text(l10n.t("script.placeholder")).foregroundStyle(.secondary).padding(6).allowsHitTesting(false) }
                }
            VoicePicker(provider: $provider, voice: $voice, preferBangla: isBangla)
            Picker(l10n.t("common.aspect"), selection: $aspect) { ForEach(AspectPreset.allCases) { Text($0.label).tag($0) } }
            Picker(l10n.t("common.style"), selection: $style) { ForEach(CaptionStyleID.allCases) { Text(l10n.t("caption.style.\($0.rawValue)")).tag($0) } }
            Toggle(l10n.t("script.useMedia"), isOn: $useMedia)
        }
    }

    private var isBangla: Bool { script.unicodeScalars.contains { (0x0980...0x09FF).contains($0.value) } || l10n.language == .bn }

    private func write() {
        guard let model = store.textModel() else { return }
        writing = true; writeError = nil
        let platform = aspect == .portrait9x16 ? "short vertical (Reels/Shorts/TikTok)" : "YouTube"
        Task {
            do { script = try await AIWriter.script(model, topic: topic, language: l10n.language, seconds: seconds, platform: platform, tone: tone) }
            catch { writeError = error.localizedDescription }
            writing = false
        }
    }

    private func create() {
        guard let voice, !script.isEmpty else { return }
        let req = ScriptToVideoRequest(script: script, voice: voice, provider: store.voiceProvider(provider), aspect: aspect,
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
    @ObservedObject var store = AIProviderStore.shared
    @State private var language: CaptionLanguage = .bangla
    @State private var sourceID: UUID?
    @State private var engine: ProviderID? = AIProviderStore.shared.routing.transcription

    var sources: [MediaItem] { state.project.media.filter { $0.kind != .image } }

    var body: some View {
        SheetFrame(title: l10n.t("tool.caption"), primary: l10n.t("caption.generate"), primaryAction: generate) {
            Picker(l10n.t("caption.source"), selection: $sourceID) { ForEach(sources) { Text($0.name).tag(Optional($0.id)) } }
            Picker(l10n.t("ai.engine"), selection: $engine) {
                Text(l10n.t("ai.onDeviceWhisper")).tag(ProviderID?.none)
                ForEach(store.readyProviders(for: .transcription)) { Text($0.displayName).tag(Optional($0)) }
            }
            Picker(l10n.t("common.language"), selection: $language) {
                Text("বাংলা").tag(CaptionLanguage.bangla); Text("English").tag(CaptionLanguage.english); Text(l10n.t("common.auto")).tag(CaptionLanguage.auto)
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
                if store.textModel() != nil && !state.project.captions.isEmpty {
                    Button(l10n.t("caption.translateBn")) { translate(.bn) }
                    Button(l10n.t("caption.translateEn")) { translate(.en) }
                }
                Spacer()
                Button(l10n.t("caption.exportSRT")) { exportSRT() }.disabled(state.project.captions.isEmpty)
            }
        }
        .onAppear { sourceID = sourceID ?? sources.first?.id }
    }

    private func generate() {
        guard let item = sources.first(where: { $0.id == sourceID }) else { return }
        let offset = state.project.tracks.flatMap(\.clips).first { if case .media(item.id) = $0.content { return true }; return false }?.start ?? 0
        let lang = language, transcriber = store.transcriber(engine)
        state.run(l10n.t("common.working")) {
            let words = try await transcriber.transcribeWords(audioURL: item.url, language: lang) { _ in }
                .map { CaptionWord(text: $0.text, start: $0.start + offset, end: $0.end + offset) }
            await MainActor.run {
                let maxWords = CaptionStyle.style(state.project.captionStyle).maxWordsPerLine
                state.edit { $0.captions = CaptionChunker.cues(from: words, maxWords: maxWords) }
            }
        }
    }

    /// Translates each cue and spreads the new words evenly over the cue's original time span.
    private func translate(_ target: AppLanguage) {
        guard let model = store.textModel() else { return }
        let cues = state.project.captions
        state.run(l10n.t("common.working")) {
            let out = try await AIWriter.translate(model, lines: cues.map(\.text), to: target)
            await MainActor.run {
                state.edit { p in
                    p.captions = zip(cues, out).map { cue, text in
                        var c = cue
                        c.words = ScriptToVideoEngine.estimateWordTimings(text, start: cue.start, duration: cue.end - cue.start)
                        return c
                    }
                }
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
    @ObservedObject var store = AIProviderStore.shared
    @State private var text = ""
    @State private var provider: ProviderID? = AIProviderStore.shared.routing.voice
    @State private var voice: VoiceOption?
    @State private var rate = 1.0
    @State private var alsoCaption = true

    var body: some View {
        SheetFrame(title: l10n.t("tool.voice"), primary: l10n.t("voice.generate"), primaryAction: generate) {
            TextEditor(text: $text).frame(height: 160)
            VoicePicker(provider: $provider, voice: $voice, preferBangla: l10n.language == .bn)
            HStack { Text(l10n.t("insp.speed")); Slider(value: $rate, in: 0.7...1.3) }
            Toggle(l10n.t("voice.alsoCaption"), isOn: $alsoCaption)
        }
    }

    private func generate() {
        guard let voice, !text.isEmpty else { return }
        let vp = store.voiceProvider(provider)
        let start = state.playhead, rate = rate, text = text, caption = alsoCaption
        state.run(l10n.t("common.working")) {
            let url = try await vp.synthesize(text, voice: voice, rate: rate)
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
