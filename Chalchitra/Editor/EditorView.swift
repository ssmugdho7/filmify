import SwiftUI

struct EditorView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n

    var body: some View {
        VStack(spacing: 0) {
            ToolBar()
            Divider()
            HSplitView {
                MediaPanel().frame(minWidth: 220, idealWidth: 260, maxWidth: 360)
                PreviewPanel().frame(minWidth: 480)
                InspectorView().frame(minWidth: 260, idealWidth: 300, maxWidth: 380)
            }
            Divider()
            TimelineView().frame(minHeight: 200, idealHeight: 240)
        }
        .overlay { if let msg = state.busyMessage { BusyOverlay(message: msg) } }
        .sheet(item: $state.activeSheet) { sheet in
            Group {
                switch sheet {
                case .script: ScriptToVideoSheet()
                case .caption: AutoCaptionSheet()
                case .voice: VoiceSheet()
                case .record: RecordSheet()
                case .reels: ReelsSheet()
                case .music: MusicVideoSheet()
                case .export: ExportSheet()
                case .settings: SettingsView()
                }
            }
            .environmentObject(state).environmentObject(l10n)
        }
        .sheet(item: $state.playingExport) { ExportPlayerView(file: $0) }
        .alert("Error", isPresented: Binding(get: { state.errorMessage != nil }, set: { if !$0 { state.errorMessage = nil } })) {
            Button("OK") { state.errorMessage = nil }
        } message: { Text(state.errorMessage ?? "") }
        .onKeyPress(.space) { state.togglePlay(); return .handled }
    }
}

struct ToolBar: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n

    var body: some View {
        HStack(spacing: 4) {
            Text(l10n.t("app.name")).font(.headline).padding(.horizontal, 8).padding(.leading, 64)
            Divider().frame(height: 24)
            tool("text.badge.star", "tool.script") { state.activeSheet = .script }
            tool("captions.bubble", "tool.caption") { state.activeSheet = .caption }
            tool("waveform", "tool.voice") { state.activeSheet = .voice }
            tool("record.circle", "tool.record") { state.activeSheet = .record }
            tool("textformat", "tool.text") { state.addText() }
            tool("square.stack.3d.up", "tool.reels") { state.activeSheet = .reels }
            tool("music.note.tv", "tool.music") { state.activeSheet = .music }
            Menu {
                ForEach(ShapeKind.allCases, id: \.self) { k in Button(k.rawValue.capitalized) { state.addShape(k) } }
            } label: { Label(l10n.t("tool.shapes"), systemImage: "square.on.circle") }
                .menuStyle(.borderlessButton).fixedSize()
            tool("rotate.3d", "tool.carousel") {
                let ids = state.project.media.filter { $0.kind == .image }.map(\.id)
                state.addClip(Clip(content: .carousel(CarouselLayer(imageIDs: ids)), start: state.playhead, duration: 8), track: 0)
            }
            Spacer()
            Picker("", selection: Binding(get: { state.project.aspect }, set: { a in state.edit { $0.aspect = a } })) {
                ForEach(AspectPreset.allCases) { Text($0.label).tag($0) }
            }.frame(width: 90)
            Picker("", selection: $l10n.languageRaw) {
                Text("English").tag("en"); Text("বাংলা").tag("bn")
            }.frame(width: 100)
            Button { state.activeSheet = .settings } label: { Image(systemName: "key.fill") }.help(l10n.t("settings.ai"))
            Button { state.activeSheet = .export } label: { Label(l10n.t("tool.export"), systemImage: "square.and.arrow.up") }
                .buttonStyle(.borderedProminent)
        }
        .padding(8)
        .background(.bar)
    }

    private func tool(_ icon: String, _ key: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            VStack(spacing: 2) { Image(systemName: icon).font(.system(size: 16)); Text(l10n.t(key)).font(.caption2) }
                .frame(minWidth: 64)
        }.buttonStyle(.borderless).help(l10n.t(key))
    }
}

struct BusyOverlay: View {
    var message: String
    var body: some View {
        ZStack {
            Color.black.opacity(0.35)
            VStack(spacing: 12) { ProgressView(); Text(message) }
                .padding(24).background(.regularMaterial, in: RoundedRectangle(cornerRadius: 12))
        }.ignoresSafeArea()
    }
}
