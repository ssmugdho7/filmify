import SwiftUI
import AVKit

struct ExportSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss
    @ObservedObject var store = AIProviderStore.shared
    @State private var selected: Set<String> = ["youtube-1080"]
    @State private var reframe: ReframeMode = .blurFill
    @State private var running = false
    @State private var current = 0
    @State private var progress: Double = 0
    @State private var frameFormat: Exporter.ImageFormat = .png
    @State private var suggestions = ""
    @State private var error: String?
    @State private var exportTask: Task<Void, Never>?

    private var chosen: [PlatformPreset] { PlatformPreset.all.filter { selected.contains($0.id) } }

    var body: some View {
        VStack(alignment: .leading, spacing: 14) {
            Text(l10n.t("tool.export")).font(.title2.bold())
            Text(l10n.t("export.pickPlatforms")).font(.callout).foregroundStyle(.secondary)
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: 8), count: 4), spacing: 8) {
                ForEach(PlatformPreset.all) { p in presetTile(p) }
            }
            HStack {
                Picker(l10n.t("export.reframe"), selection: $reframe) {
                    ForEach(ReframeMode.allCases) { Text(l10n.t($0.titleKey)).tag($0) }
                }.pickerStyle(.segmented).frame(maxWidth: 420)
                Spacer()
            }
            ForEach(warnings, id: \.self) { Label($0, systemImage: "exclamationmark.triangle").font(.caption).foregroundStyle(.orange) }
            if running {
                HStack {
                    ProgressView(value: (Double(current) + progress) / Double(max(chosen.count, 1))) {
                        Text("\(chosen[safe: current]?.name ?? "") (\(current + 1)/\(chosen.count))").font(.caption)
                    }
                    Button(l10n.t("common.cancel")) { exportTask?.cancel() }
                }
            }
            if let error { Text(error).font(.caption).foregroundStyle(.red) }

            HStack {
                Button(l10n.t("export.video") + " (\(chosen.count))") { exportAll() }
                    .buttonStyle(.borderedProminent).disabled(chosen.isEmpty || running)
                Spacer()
                Picker("", selection: $frameFormat) { Text("PNG").tag(Exporter.ImageFormat.png); Text("JPG").tag(Exporter.ImageFormat.jpg) }.frame(width: 90)
                Button(l10n.t("tool.frame")) { exportFrame() }.disabled(running)
            }

            if !state.exports.isEmpty {
                Divider()
                Text(l10n.t("export.done")).font(.headline)
                ForEach(state.exports.prefix(8)) { f in ExportRow(file: f) }
            }

            if store.textModel() != nil {
                Divider()
                HStack {
                    Text(l10n.t("ai.titles")).font(.headline)
                    Spacer()
                    Button(l10n.t("ai.write")) { suggest() }.disabled(state.project.captions.isEmpty)
                }
                if !suggestions.isEmpty {
                    ScrollView { Text(suggestions).textSelection(.enabled).frame(maxWidth: .infinity, alignment: .leading) }.frame(height: 140)
                }
            }

            HStack { Spacer(); Button(l10n.t("common.close")) { dismiss() }.keyboardShortcut(.cancelAction) }
        }
        .padding(20).frame(width: 760)
        .onDisappear { exportTask?.cancel() }
    }

    private func presetTile(_ p: PlatformPreset) -> some View {
        let r = p.resolved(for: state.project)
        let on = selected.contains(p.id)
        return Button {
            if on { selected.remove(p.id) } else { selected.insert(p.id) }
        } label: {
            HStack(spacing: 8) {
                AspectThumb(size: r.size, on: on)
                VStack(alignment: .leading, spacing: 2) {
                    Label(p.name, systemImage: p.icon).font(.caption.bold()).lineLimit(1)
                    Text("\(r.width)×\(r.height) · \(r.ratioLabel)").font(.caption2).foregroundStyle(.secondary)
                }
                Spacer(minLength: 0)
            }
            .padding(8).frame(maxWidth: .infinity)
            .background(on ? Color.accentColor.opacity(0.18) : Color.secondary.opacity(0.08), in: RoundedRectangle(cornerRadius: 8))
            .overlay(RoundedRectangle(cornerRadius: 8).stroke(on ? Color.accentColor : .clear, lineWidth: 1.5))
        }.buttonStyle(.plain)
    }

    private var warnings: [String] {
        let d = state.project.duration
        return chosen.compactMap { p in
            guard let m = p.maxSeconds, d > m else { return nil }
            return "\(p.name): " + String(format: l10n.t("export.tooLong"), Int(d), Int(m))
        }
    }

    /// Exports each chosen platform in turn. One platform failing does not stop the others;
    /// every failure is listed at the end. Cancel stops after cleaning up the half-written file.
    private func exportAll() {
        let project = state.project, levels = state.audioLevels, presets = chosen, reframe = reframe
        running = true; error = nil; current = 0; progress = 0
        exportTask = Task {
            var failures: [String] = []
            do {
                let dir = try Exporter.folder(for: project)
                for (i, p) in presets.enumerated() {
                    try Task.checkCancellation()
                    current = i; progress = 0
                    let url = dir.appendingPathComponent(Exporter.fileName(project, p))
                    do {
                        try await Exporter.exportVideo(project, preset: p, reframe: reframe, to: url, audioLevels: levels) { v in
                            Task { @MainActor in progress = v }
                        }
                        state.exports.insert(ExportedFile(url: url, preset: p.resolved(for: project)), at: 0)
                    } catch is CancellationError {
                        throw CancellationError()
                    } catch {
                        failures.append("\(p.name): \(error.localizedDescription)")
                    }
                }
            } catch is CancellationError {
                failures.append(l10n.t("export.cancelled"))
            } catch {
                failures.append(error.localizedDescription)
            }
            self.error = failures.isEmpty ? nil : failures.joined(separator: "\n")
            running = false
            exportTask = nil
        }
    }

    private func exportFrame() {
        let project = state.project, t = state.playhead, levels = state.audioLevels, f = frameFormat
        let preset = chosen.first, reframe = reframe
        state.run(l10n.t("common.working")) {
            let dir = try Exporter.folder(for: project)
            let url = dir.appendingPathComponent("\(Exporter.safeName(project.name))-\(preset?.id ?? "frame")-\(Int(t * 1000)).\(f.rawValue)")
            try await Exporter.exportFrame(project, at: t, format: f, preset: preset, reframe: reframe, to: url, audioLevels: levels)
            await MainActor.run { NSWorkspace.shared.activateFileViewerSelecting([url]) }
        }
    }

    private func suggest() {
        guard let m = store.textModel() else { return }
        let platform = chosen.first?.name ?? "YouTube", text = state.transcriptText, lang = l10n.language
        Task {
            do { suggestions = try await AIWriter.titlesAndHashtags(m, transcript: text, platform: platform, language: lang) }
            catch { self.error = error.localizedDescription }
        }
    }
}

struct AspectThumb: View {
    var size: CGSize
    var on: Bool
    var body: some View {
        let s = 26 / max(size.width, size.height)
        RoundedRectangle(cornerRadius: 3)
            .stroke(on ? Color.accentColor : .secondary, lineWidth: 1.5)
            .frame(width: max(size.width * s, 6), height: max(size.height * s, 6))
            .frame(width: 28, height: 28)
    }
}

struct ExportRow: View {
    @EnvironmentObject var state: AppState
    let file: ExportedFile
    var body: some View {
        HStack {
            Image(systemName: file.preset.icon)
            VStack(alignment: .leading) {
                Text(file.url.lastPathComponent).font(.callout).lineLimit(1)
                Text("\(file.preset.width)×\(file.preset.height)").font(.caption2).foregroundStyle(.secondary)
            }
            Spacer()
            Button { state.playingExport = file } label: { Image(systemName: "play.circle") }.help(L10n.shared.t("export.play"))
            Button { NSWorkspace.shared.activateFileViewerSelecting([file.url]) } label: { Image(systemName: "folder") }.help(L10n.shared.t("export.showInFinder"))
            ShareButton(url: file.url)
        }.buttonStyle(.borderless)
    }
}

/// macOS share menu (AirDrop, Mail, Messages, Photos, YouTube via browser extensions, etc.).
struct ShareButton: NSViewRepresentable {
    let url: URL
    func makeNSView(context: Context) -> NSButton {
        let b = NSButton(image: NSImage(systemSymbolName: "square.and.arrow.up", accessibilityDescription: "Share")!,
                         target: context.coordinator, action: #selector(Coordinator.share(_:)))
        b.isBordered = false
        return b
    }
    func updateNSView(_ nsView: NSButton, context: Context) { context.coordinator.url = url }
    func makeCoordinator() -> Coordinator { Coordinator(url: url) }
    final class Coordinator: NSObject {
        var url: URL
        init(url: URL) { self.url = url }
        @objc func share(_ sender: NSButton) {
            NSSharingServicePicker(items: [url]).show(relativeTo: sender.bounds, of: sender, preferredEdge: .minY)
        }
    }
}

/// Plays an exported file inside the app, sized to the file's own shape.
struct ExportPlayerView: View {
    let file: ExportedFile
    @Environment(\.dismiss) var dismiss
    @State private var player = AVPlayer()

    var body: some View {
        let s = file.preset.size
        let scale = min(900 / s.width, 640 / s.height)
        VStack(spacing: 0) {
            VideoPlayer(player: player).frame(width: s.width * scale, height: s.height * scale)
            HStack {
                Text(file.url.lastPathComponent).font(.caption).lineLimit(1)
                Spacer()
                ShareButton(url: file.url).frame(width: 24)
                Button(L10n.shared.t("export.showInFinder")) { NSWorkspace.shared.activateFileViewerSelecting([file.url]) }
                Button(L10n.shared.t("common.close")) { dismiss() }.keyboardShortcut(.cancelAction)
            }.padding(10)
        }
        .onAppear { player.replaceCurrentItem(with: AVPlayerItem(url: file.url)); player.play() }
        .onDisappear { player.pause() }
    }
}
