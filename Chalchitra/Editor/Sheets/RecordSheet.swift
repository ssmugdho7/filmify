import SwiftUI
import ScreenCaptureKit
import AVFoundation

struct RecordSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss
    @StateObject private var recorder = ScreenRecorder()
    @State private var useWindow = false
    @State private var displayID: CGDirectDisplayID?
    @State private var windowID: CGWindowID?
    @State private var fps = 30
    @State private var mic = true
    @State private var system = true

    var body: some View {
        SheetFrame(title: l10n.t("tool.record"), primary: l10n.t("record.start"), primaryAction: start) {
            Picker("", selection: $useWindow) { Text(l10n.t("record.display")).tag(false); Text(l10n.t("record.window")).tag(true) }
                .pickerStyle(.segmented)
            if useWindow {
                Picker(l10n.t("record.window"), selection: $windowID) {
                    ForEach(recorder.windows, id: \.windowID) { w in
                        Text("\(w.owningApplication?.applicationName ?? "") — \(w.title ?? "")").tag(Optional(w.windowID))
                    }
                }
            } else {
                Picker(l10n.t("record.display"), selection: $displayID) {
                    ForEach(recorder.displays, id: \.displayID) { d in Text("Display \(d.displayID) (\(d.width)×\(d.height))").tag(Optional(d.displayID)) }
                }
            }
            Picker("FPS", selection: $fps) { Text("30").tag(30); Text("60").tag(60) }.pickerStyle(.segmented)
            Toggle(l10n.t("record.mic"), isOn: $mic)
            Toggle(l10n.t("record.system"), isOn: $system)
            Text("Clicks and cursor movement are saved so you can add highlight, ripple, spotlight and auto-zoom afterwards.")
                .font(.caption).foregroundStyle(.secondary)
        }
        .task {
            do {
                try await recorder.refreshSources()
                displayID = recorder.displays.first?.displayID
                windowID = recorder.windows.first?.windowID
            } catch { state.errorMessage = "Allow Screen Recording in System Settings › Privacy & Security, then reopen." }
        }
    }

    private func start() {
        let target: ScreenRecorder.Target
        if useWindow, let w = recorder.windows.first(where: { $0.windowID == windowID }) { target = .window(w) }
        else if let d = recorder.displays.first(where: { $0.displayID == displayID }) { target = .display(d) }
        else { return }
        recorder.fps = fps; recorder.recordMic = mic; recorder.recordSystemAudio = system
        let rec = recorder
        let dir = (try? FileManager.default.url(for: .moviesDirectory, in: .userDomainMask, appropriateFor: nil, create: true))
            ?? FileManager.default.temporaryDirectory
        Task { @MainActor in
            do {
                try await rec.start(target: target, outputDir: dir)
                StopBar.show(recorder: rec) { result in
                    Task { await state.addRecording(result) }
                }
            } catch { state.errorMessage = error.localizedDescription }
        }
    }
}

/// Floating stop bar. It lives in our own app, which the capture filter excludes, so it never shows in the video.
@MainActor
enum StopBar {
    private static var panel: NSPanel?

    static func show(recorder: ScreenRecorder, onFinish: @escaping (ScreenRecorder.Result) -> Void) {
        let p = NSPanel(contentRect: NSRect(x: 0, y: 0, width: 200, height: 44),
                        styleMask: [.nonactivatingPanel, .hudWindow, .utilityWindow], backing: .buffered, defer: false)
        p.level = .floating
        p.isMovableByWindowBackground = true
        p.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        p.contentView = NSHostingView(rootView: StopBarView(recorder: recorder) {
            Task { @MainActor in
                if let r = try? await recorder.stop() { onFinish(r) }
                panel?.close(); panel = nil
            }
        })
        if let screen = NSScreen.main {
            p.setFrameOrigin(NSPoint(x: screen.visibleFrame.midX - 100, y: screen.visibleFrame.maxY - 60))
        }
        p.orderFrontRegardless()
        panel = p
    }
}

struct StopBarView: View {
    @ObservedObject var recorder: ScreenRecorder
    var stop: () -> Void
    var body: some View {
        HStack {
            Circle().fill(.red).frame(width: 10, height: 10)
            Text(String(format: "%02d:%02d", Int(recorder.elapsed) / 60, Int(recorder.elapsed) % 60)).monospacedDigit()
            Spacer()
            Button("Stop", action: stop).buttonStyle(.borderedProminent).tint(.red)
        }.padding(.horizontal, 12).frame(width: 200, height: 44)
    }
}

extension AppState {
    func addRecording(_ r: ScreenRecorder.Result) async {
        let dur = (try? await AVURLAsset(url: r.videoURL).load(.duration).seconds) ?? 0
        var video = MediaItem(url: r.videoURL, kind: .video, duration: dur)
        video.cursor = r.cursor
        var micItem: MediaItem?
        if let m = r.micURL { micItem = MediaItem(url: m, kind: .audio, duration: dur) }
        edit { p in
            p.media.append(video)
            var clip = Clip(content: .media(video.id), start: 0, duration: dur)
            clip.cursorFX = CursorFX()
            p.tracks[0].clips.append(clip)
            if let micItem {
                p.media.append(micItem)
                p.tracks[2].clips.append(Clip(content: .media(micItem.id), start: 0, duration: dur))
            }
        }
    }
}
