import SwiftUI
import UniformTypeIdentifiers

// MARK: Caption editor

/// Fix words Whisper got wrong, retime cues, merge and split them.
struct CaptionEditorSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss
    @State private var drafts: [UUID: String] = [:]
    private let step = 0.1

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Text(l10n.t("caption.edit")).font(.title2.bold())
                Spacer()
                Button { state.editCaptions { CaptionEditing.add(&$0, at: state.playhead, text: l10n.t("caption.newText")) } } label: {
                    Label(l10n.t("caption.addAtPlayhead"), systemImage: "plus")
                }
            }
            Text(l10n.t("caption.editHelp")).font(.caption).foregroundStyle(.secondary)
            if state.project.captions.isEmpty {
                Text(l10n.t("caption.none")).foregroundStyle(.secondary).frame(maxWidth: .infinity, minHeight: 200)
            } else {
                ScrollViewReader { proxy in
                    List {
                        ForEach(state.project.captions) { cue in row(cue).id(cue.id) }
                    }
                    .frame(minHeight: 380)
                    .onAppear {
                        if let c = state.project.captions.first(where: { $0.end >= state.playhead }) { proxy.scrollTo(c.id, anchor: .center) }
                    }
                }
            }
            HStack {
                Button(l10n.t("caption.exportSRT")) { exportSRT() }.disabled(state.project.captions.isEmpty)
                Spacer()
                Button(l10n.t("common.close")) { commitAll(); dismiss() }.keyboardShortcut(.cancelAction)
            }
        }
        .padding(20).frame(width: 720)
    }

    private func row(_ cue: CaptionCue) -> some View {
        let active = state.playhead >= cue.start && state.playhead < cue.end
        return VStack(alignment: .leading, spacing: 4) {
            HStack(spacing: 6) {
                Button { state.seek(cue.start) } label: { Image(systemName: "play.circle") }.buttonStyle(.borderless)
                nudge(cue, start: true)
                Text("→").foregroundStyle(.secondary)
                nudge(cue, start: false)
                Spacer()
                Button { state.editCaptions { CaptionEditing.shift(&$0, id: cue.id, by: -step) } } label: { Image(systemName: "arrow.left.to.line") }
                    .help(l10n.t("caption.earlier"))
                Button { state.editCaptions { CaptionEditing.shift(&$0, id: cue.id, by: step) } } label: { Image(systemName: "arrow.right.to.line") }
                    .help(l10n.t("caption.later"))
                Button { state.editCaptions { CaptionEditing.split(&$0, id: cue.id) } } label: { Image(systemName: "scissors") }
                    .help(l10n.t("caption.split")).disabled(cue.words.count < 2)
                Button { state.editCaptions { CaptionEditing.mergeWithNext(&$0, id: cue.id) } } label: { Image(systemName: "arrow.down.right.and.arrow.up.left") }
                    .help(l10n.t("caption.merge")).disabled(state.project.captions.last?.id == cue.id)
                Button(role: .destructive) { state.editCaptions { CaptionEditing.delete(&$0, id: cue.id) } } label: { Image(systemName: "trash") }
                    .help(l10n.t("menu.delete"))
            }.buttonStyle(.borderless)
            TextField("", text: Binding(get: { drafts[cue.id] ?? cue.text }, set: { drafts[cue.id] = $0 }), axis: .vertical)
                .textFieldStyle(.roundedBorder).lineLimit(1...3)
                .onSubmit { commit(cue.id) }
        }
        .padding(4)
        .background(active ? Color.accentColor.opacity(0.12) : .clear, in: RoundedRectangle(cornerRadius: 6))
    }

    private func nudge(_ cue: CaptionCue, start: Bool) -> some View {
        HStack(spacing: 2) {
            Button { state.editCaptions { start ? CaptionEditing.trim(&$0, id: cue.id, start: -step) : CaptionEditing.trim(&$0, id: cue.id, end: -step) } }
                label: { Image(systemName: "minus") }
            Text(String(format: "%.1fs", start ? cue.start : cue.end)).font(.caption.monospacedDigit()).frame(width: 46)
            Button { state.editCaptions { start ? CaptionEditing.trim(&$0, id: cue.id, start: step) : CaptionEditing.trim(&$0, id: cue.id, end: step) } }
                label: { Image(systemName: "plus") }
        }.help(l10n.t(start ? "caption.nudgeStart" : "caption.nudgeEnd"))
    }

    private func commit(_ id: UUID) {
        guard let text = drafts.removeValue(forKey: id), text != state.project.captions.first(where: { $0.id == id })?.text else { return }
        state.editCaptions { CaptionEditing.setText(&$0, id: id, text: text) }
    }

    private func commitAll() { for id in Array(drafts.keys) { commit(id) } }

    private func exportSRT() {
        commitAll()
        let panel = NSSavePanel()
        panel.allowedContentTypes = [UTType(filenameExtension: "srt") ?? .plainText]
        panel.nameFieldStringValue = "\(Exporter.safeName(state.project.name)).srt"
        if panel.runModal() == .OK, let url = panel.url {
            do { try SRT.export(state.project.captions).write(to: url, atomically: true, encoding: .utf8) }
            catch { state.errorMessage = error.localizedDescription }
        }
    }
}

// MARK: Brand Kit

struct BrandKitSheet: View {
    @EnvironmentObject var l10n: L10n
    @EnvironmentObject var state: AppState
    @Environment(\.dismiss) var dismiss
    @ObservedObject var store = BrandKitStore.shared

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(l10n.t("brand.title")).font(.title2.bold())
            Text(l10n.t("brand.help")).font(.caption).foregroundStyle(.secondary)
            Form {
                TextField(l10n.t("brand.name"), text: $store.kit.name)
                HStack {
                    Text(l10n.t("tool.logo"))
                    Spacer()
                    if let url = store.logoURL, let img = NSImage(contentsOf: url) {
                        Image(nsImage: img).resizable().scaledToFit().frame(height: 48)
                            .padding(4).background(Color.secondary.opacity(0.15), in: RoundedRectangle(cornerRadius: 6))
                        Button(l10n.t("settings.remove")) { store.removeLogo() }
                    }
                    Button(l10n.t("brand.chooseLogo")) { chooseLogo() }
                }
                HStack {
                    Text(l10n.t("brand.colors"))
                    Spacer()
                    ForEach(BrandKit.Role.allCases, id: \.self) { role in
                        VStack(spacing: 2) {
                            ColorPicker("", selection: Binding(get: { Color(nsColor: store.kit.color(role).nsColor) },
                                                               set: { v in setColor(role, RGBA(nsColor: NSColor(v))) }))
                                .labelsHidden()
                            Text(l10n.name("brand.role", "\(role)")).font(.caption2).foregroundStyle(.secondary)
                        }
                    }
                }
                Picker(l10n.t("brand.headingFont"), selection: $store.kit.headingFont) {
                    ForEach(FontLibrary.choices(including: store.kit.headingFont), id: \.self) { Text(FontLibrary.displayName($0)).tag($0) }
                }
                Picker(l10n.t("brand.bodyFont"), selection: $store.kit.bodyFont) {
                    ForEach(FontLibrary.choices(including: store.kit.bodyFont), id: \.self) { Text(FontLibrary.displayName($0)).tag($0) }
                }
                TextField(l10n.t("brand.cta"), text: $store.kit.cta)
                TextField(l10n.t("brand.handle"), text: $store.kit.handle, prompt: Text("@yourbrand"))
                TextField(l10n.t("brand.website"), text: $store.kit.website, prompt: Text("yourbrand.com"))
                TextField(l10n.t("brand.phone"), text: $store.kit.phone)
            }
            HStack {
                Button(l10n.t("logo.add")) { state.addLogo(); dismiss() }.disabled(store.logoURL == nil)
                Spacer()
                Button(l10n.t("common.close")) { dismiss() }.keyboardShortcut(.defaultAction)
            }
        }
        .padding(20).frame(width: 600)
    }

    private func setColor(_ role: BrandKit.Role, _ c: RGBA) {
        while store.kit.colors.count <= role.rawValue { store.kit.colors.append(BrandKit().colors[store.kit.colors.count]) }
        store.kit.colors[role.rawValue] = c
    }

    private func chooseLogo() {
        let p = NSOpenPanel(); p.allowedContentTypes = [.png, .jpeg, .heic, .tiff, .svg, .image]
        guard p.runModal() == .OK, let url = p.url else { return }
        do { try store.setLogo(from: url) } catch { state.errorMessage = error.localizedDescription }
    }
}

// MARK: Custom canvas

struct CanvasSizeSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var width = 1080
    @State private var height = 1920

    private let common: [(String, Int, Int)] = [
        ("YouTube 4K", 3840, 2160), ("1080p", 1920, 1080), ("720p", 1280, 720), ("Story / Reel", 1080, 1920),
        ("Square", 1080, 1080), ("Feed 4:5", 1080, 1350), ("Pinterest 2:3", 1000, 1500), ("Banner 3:1", 1500, 500),
    ]

    var body: some View {
        SheetFrame(title: l10n.t("canvas.custom"), primary: l10n.t("canvas.apply"), primaryAction: { state.setCanvas(width: width, height: height) }) {
            HStack {
                TextField(l10n.t("canvas.width"), value: $width, format: .number).frame(width: 100)
                Text("×")
                TextField(l10n.t("canvas.height"), value: $height, format: .number).frame(width: 100)
                Text(l10n.t("canvas.pixels")).foregroundStyle(.secondary)
                Button { swap(&width, &height) } label: { Image(systemName: "arrow.left.arrow.right") }.help(l10n.t("canvas.swap"))
            }
            LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 4)) {
                ForEach(common, id: \.0) { name, w, h in
                    Button { width = w; height = h } label: {
                        VStack { Text(name).font(.caption.bold()); Text("\(w)×\(h)").font(.caption2).foregroundStyle(.secondary) }
                            .frame(maxWidth: .infinity)
                    }
                }
            }
            Text(l10n.t("canvas.note")).font(.caption).foregroundStyle(.secondary)
            if state.project.customSize != nil {
                Button(l10n.t("canvas.reset")) { state.setCanvas(width: nil, height: nil) }
            }
        }
        .onAppear { width = Int(state.project.canvasSize.width); height = Int(state.project.canvasSize.height) }
    }
}
