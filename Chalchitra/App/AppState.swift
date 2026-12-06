import SwiftUI
import AVFoundation
import UniformTypeIdentifiers

@MainActor
final class AppState: ObservableObject {
    @Published var project = Project() { didSet { scheduleRebuild() } }
    @Published var selectedClipID: UUID?
    @Published var playhead: Double = 0
    @Published var isPlaying = false
    @Published var busyMessage: String?
    @Published var errorMessage: String?
    @Published var activeSheet: Sheet?
    @Published var projectURL: URL?
    /// Preview the project as it will look on a platform (reframed + safe zones). nil = project canvas.
    @Published var previewPreset: PlatformPreset? { didSet { scheduleRebuild() } }
    @Published var previewReframe: ReframeMode = .blurFill { didSet { scheduleRebuild() } }
    @Published var showSafeZones = true
    @Published var exports: [ExportedFile] = []
    @Published var playingExport: ExportedFile?

    enum Sheet: String, Identifiable { case script, caption, captionEdit, voice, record, reels, music, export, settings, brand, canvas, ad; var id: String { rawValue } }

    let player = AVPlayer()
    var audioLevels: [UUID: AudioLevels] = [:]
    private var rebuildTask: Task<Void, Never>?
    private var timeObserver: Any?
    private var undoStack: [Project] = []
    private var redoStack: [Project] = []

    init() {
        timeObserver = player.addPeriodicTimeObserver(forInterval: CMTime(value: 1, timescale: 30), queue: .main) { [weak self] t in
            Task { @MainActor in
                guard let self, self.isPlaying else { return }
                self.playhead = t.seconds
            }
        }
        scheduleRebuild()
    }

    // MARK: - Editing with undo

    func edit(_ change: (inout Project) -> Void) {
        undoStack.append(project); redoStack.removeAll()
        if undoStack.count > 200 { undoStack.removeFirst() }
        change(&project)
    }
    func undo() { guard let p = undoStack.popLast() else { return }; redoStack.append(project); project = p }
    func redo() { guard let p = redoStack.popLast() else { return }; undoStack.append(project); project = p }

    var selectedClip: Clip? {
        guard let id = selectedClipID else { return nil }
        return project.tracks.flatMap(\.clips).first { $0.id == id }
    }

    func updateSelected(_ change: (inout Clip) -> Void) {
        guard let id = selectedClipID else { return }
        edit { p in
            for ti in p.tracks.indices {
                if let ci = p.tracks[ti].clips.firstIndex(where: { $0.id == id }) { change(&p.tracks[ti].clips[ci]) }
            }
        }
    }

    // MARK: - Media

    func importMedia(urls: [URL]) async {
        for url in urls {
            let type = UTType(filenameExtension: url.pathExtension)
            let kind: MediaKind
            if type?.conforms(to: .movie) == true { kind = .video }
            else if type?.conforms(to: .audio) == true { kind = .audio }
            else if type?.conforms(to: .image) == true { kind = .image }
            else { continue }
            var duration = 5.0
            if kind != .image { duration = (try? await AVURLAsset(url: url).load(.duration).seconds) ?? 5 }
            let item = MediaItem(url: url, kind: kind, duration: duration)
            edit { $0.media.append(item) }
            if kind == .audio { audioLevels[item.id] = try? await AudioLevels.analyze(url: url, fps: Double(project.fps)) }
        }
    }

    func addToTimeline(_ item: MediaItem, at time: Double? = nil) {
        edit { p in
            let ti = item.kind == .audio ? 2 : 0
            let start = time ?? (p.tracks[ti].clips.map(\.end).max() ?? 0)
            p.tracks[ti].clips.append(Clip(content: .media(item.id), start: start, duration: item.duration))
        }
    }

    func addClip(_ clip: Clip, track: Int = 1) {
        edit { $0.tracks[track].clips.append(clip) }
        selectedClipID = clip.id
    }

    func addText(_ text: String = "আপনার লেখা / Your text", animation: TextAnimation = .fadeUp) {
        var layer = TextLayer(text: text, animation: animation)
        layer.fontName = BrandKitStore.shared.kit.headingFont
        addClip(Clip(content: .text(layer), start: playhead, duration: 4))
    }

    func addShape(_ kind: ShapeKind) {
        addClip(Clip(content: .shape(ShapeLayer(kind: kind)), start: playhead, duration: 4))
    }

    func addSoundEffect(_ sfx: SoundEffect) {
        guard let url = try? sfx.url() else { return }
        let item = MediaItem(url: url, kind: .audio, duration: (try? AVAudioFile(forReading: url)).map { Double($0.length) / $0.fileFormat.sampleRate } ?? 1)
        edit { p in
            p.media.append(item)
            p.tracks[2].clips.append(Clip(content: .media(item.id), start: playhead, duration: item.duration))
        }
    }

    /// Split the selected clip (or whatever is under the playhead on the top track) at the playhead.
    func splitAtPlayhead() {
        let t = playhead
        edit { p in
            for ti in p.tracks.indices {
                guard let ci = p.tracks[ti].clips.firstIndex(where: { ($0.id == selectedClipID || selectedClipID == nil) && t > $0.start && t < $0.end }) else { continue }
                let o = p.tracks[ti].clips[ci]
                var a = o, b = o
                let cut = o.sourceTime(atLocal: t - o.start)
                a.duration = t - o.start
                b.id = UUID(); b.start = t; b.duration = o.end - t
                b.sourceIn = cut; b.transitionIn = .none
                if o.hasSpeedRamp {
                    // Each half keeps the same source and plays it at that half's average speed.
                    a.speedRamp = nil; b.speedRamp = nil
                    a.speed = (cut - o.sourceIn) / max(a.duration, 0.001)
                    b.speed = (o.sourceIn + o.sourceSpan - cut) / max(b.duration, 0.001)
                }
                p.tracks[ti].clips[ci] = a; p.tracks[ti].clips.insert(b, at: ci + 1)
                return
            }
        }
    }

    func deleteSelected() {
        guard let id = selectedClipID else { return }
        edit { p in for ti in p.tracks.indices { p.tracks[ti].clips.removeAll { $0.id == id } } }
        selectedClipID = nil
    }

    func addKeyframeAtPlayhead() {
        updateSelected { c in
            let local = playhead - c.start
            c.keyframes.removeAll { abs($0.time - local) < 0.02 }
            c.keyframes.append(Keyframe(time: local, transform: c.transform(atLocal: local)))
        }
    }

    // MARK: - Playback

    private func scheduleRebuild() {
        rebuildTask?.cancel()
        rebuildTask = Task { [weak self] in
            try? await Task.sleep(nanoseconds: 150_000_000)
            guard let self, !Task.isCancelled else { return }
            do {
                let spec = self.previewPreset.map { p -> OutputSpec in
                    let r = p.resolved(for: self.project)
                    return OutputSpec(size: r.size, fps: self.project.fps, reframe: self.previewReframe)
                }
                let built = try await CompositionBuilder.build(self.project, audioLevels: self.audioLevels, output: spec)
                guard !Task.isCancelled else { return }
                let item = built.playerItem()
                self.player.replaceCurrentItem(with: item)
                await self.player.seek(to: CMTime(seconds: self.playhead, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
                if self.isPlaying { self.player.play() }
            } catch { self.errorMessage = error.localizedDescription }
        }
    }

    func togglePlay() {
        isPlaying.toggle()
        isPlaying ? player.play() : player.pause()
    }

    func seek(_ t: Double) {
        playhead = min(max(t, 0), project.duration)
        player.seek(to: CMTime(seconds: playhead, preferredTimescale: 600), toleranceBefore: .zero, toleranceAfter: .zero)
    }

    // MARK: - Save / open

    func save(to url: URL? = nil) {
        let target = url ?? projectURL
        guard let target else { return }
        do {
            let data = try JSONEncoder().encode(project)
            try data.write(to: target)
            projectURL = target
        } catch { errorMessage = error.localizedDescription }
    }

    func open(_ url: URL) {
        do {
            let loaded = try JSONDecoder().decode(Project.self, from: Data(contentsOf: url))
            audioLevels = [:]
            project = loaded
            projectURL = url; undoStack.removeAll(); redoStack.removeAll()
            Task { await analyzeVisualizerAudio() }
        } catch { errorMessage = error.localizedDescription }
    }

    /// Audio levels for music visualizers are not saved in the project file; rebuild them after opening.
    func analyzeVisualizerAudio() async {
        let ids = Set(project.tracks.flatMap(\.clips).compactMap { clip -> UUID? in
            if case .visualizer(let v) = clip.content { return v.audioID }
            return nil
        })
        var changed = false
        for item in project.media where ids.contains(item.id) && audioLevels[item.id] == nil {
            if let levels = try? await AudioLevels.analyze(url: item.url, fps: Double(project.fps)) {
                audioLevels[item.id] = levels; changed = true
            }
        }
        if changed { scheduleRebuild() }
    }

    // MARK: - Long tasks

    func run(_ message: String, _ work: @escaping () async throws -> Void) {
        busyMessage = message
        Task {
            do { try await work() } catch { errorMessage = error.localizedDescription }
            busyMessage = nil
        }
    }

    var downloadsURL: URL { FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0] }

    var previewCanvasSize: CGSize { previewPreset?.resolved(for: project).size ?? project.canvasSize }

    /// Plain text of all captions, for AI titles/hashtags.
    var transcriptText: String { project.captions.map(\.text).joined(separator: " ") }
}


struct ExportedFile: Identifiable, Hashable {
    var id = UUID()
    var url: URL
    var preset: PlatformPreset
    var date = Date()
}
