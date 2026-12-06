import Foundation
import ScreenCaptureKit
import AVFoundation
import AppKit

/// Records a display or window with ScreenCaptureKit, plus mic, and logs cursor movement and clicks
/// so highlight, click, spotlight and auto-zoom effects can be added afterwards.
@MainActor
final class ScreenRecorder: NSObject, ObservableObject {
    enum Target: Hashable { case display(SCDisplay), window(SCWindow) }

    @Published var isRecording = false
    @Published var elapsed: Double = 0
    @Published var displays: [SCDisplay] = []
    @Published var windows: [SCWindow] = []

    var fps = 30
    var recordMic = true
    var recordSystemAudio = true

    private var stream: SCStream?
    private var writer: AVAssetWriter?
    private var videoInput: AVAssetWriterInput?
    private var audioInput: AVAssetWriterInput?
    private var micRecorder: AVAudioRecorder?
    private var sessionStarted = false
    private var startDate = Date()
    private var cursor = CursorTrack()
    private var clickMonitor: Any?
    private var cursorTimer: Timer?
    private var captureRect = CGRect.zero
    private let sampleQueue = DispatchQueue(label: "screen.samples")

    struct Result { var videoURL: URL; var micURL: URL?; var cursor: CursorTrack }

    enum RecorderError: LocalizedError {
        case screenPermission, micPermission, nothingToRecord, notRecording
        var errorDescription: String? {
            switch self {
            case .screenPermission:
                return "Chalchitra Studio needs permission to record the screen. Open System Settings › Privacy & Security › " +
                    "Screen & System Audio Recording, turn on Chalchitra Studio, then quit and reopen the app."
            case .micPermission:
                return "Microphone access is off. Turn on Chalchitra Studio in System Settings › Privacy & Security › " +
                    "Microphone, or record without the microphone."
            case .nothingToRecord:
                return "No display or window is available to record. If you just allowed screen recording, quit and reopen Chalchitra Studio."
            case .notRecording:
                return "The recording did not start, so there is nothing to save."
            }
        }
    }

    /// Opens System Settings at the Screen Recording page.
    static func openScreenRecordingSettings() {
        if let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture") {
            NSWorkspace.shared.open(url)
        }
    }

    func refreshSources() async throws {
        // Ask macOS first: without permission ScreenCaptureKit fails with an unhelpful error.
        if !CGPreflightScreenCaptureAccess() {
            _ = CGRequestScreenCaptureAccess()     // shows the system prompt once
            throw RecorderError.screenPermission
        }
        let content: SCShareableContent
        do { content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true) }
        catch { throw RecorderError.screenPermission }
        displays = content.displays
        windows = content.windows.filter { ($0.title?.isEmpty == false) && $0.owningApplication?.bundleIdentifier != Bundle.main.bundleIdentifier }
    }

    func start(target: Target, outputDir: URL) async throws {
        if recordMic {
            let allowed = await AVCaptureDevice.requestAccess(for: .audio)
            if !allowed { throw RecorderError.micPermission }
        }
        let content = try await SCShareableContent.excludingDesktopWindows(true, onScreenWindowsOnly: true)
        // Exclude our own app so the floating stop bar never appears in the recording.
        let ownApps = content.applications.filter { $0.bundleIdentifier == Bundle.main.bundleIdentifier }
        let filter: SCContentFilter
        let size: CGSize
        switch target {
        case .display(let d):
            filter = SCContentFilter(display: d, excludingApplications: ownApps, exceptingWindows: [])
            size = CGSize(width: d.width * 2, height: d.height * 2)
            captureRect = d.frame
        case .window(let w):
            filter = SCContentFilter(desktopIndependentWindow: w)
            size = CGSize(width: w.frame.width * 2, height: w.frame.height * 2)
            captureRect = w.frame
        }

        let config = SCStreamConfiguration()
        config.width = Int(size.width); config.height = Int(size.height)
        config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(fps))
        config.showsCursor = true
        config.capturesAudio = recordSystemAudio
        config.queueDepth = 6

        let url = outputDir.appendingPathComponent("recording-\(Int(Date().timeIntervalSince1970)).mov")
        let writer = try AVAssetWriter(outputURL: url, fileType: .mov)
        let vIn = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264, AVVideoWidthKey: config.width, AVVideoHeightKey: config.height])
        vIn.expectsMediaDataInRealTime = true
        writer.add(vIn)
        if recordSystemAudio {
            let aIn = AVAssetWriterInput(mediaType: .audio, outputSettings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48_000, AVNumberOfChannelsKey: 2, AVEncoderBitRateKey: 192_000])
            aIn.expectsMediaDataInRealTime = true
            writer.add(aIn)
            audioInput = aIn
        }
        writer.startWriting()
        self.writer = writer; self.videoInput = vIn; sessionStarted = false

        let stream = SCStream(filter: filter, configuration: config, delegate: nil)
        try stream.addStreamOutput(self, type: .screen, sampleHandlerQueue: sampleQueue)
        if recordSystemAudio { try stream.addStreamOutput(self, type: .audio, sampleHandlerQueue: sampleQueue) }
        do {
            try await stream.startCapture()
        } catch {
            writer.cancelWriting(); self.writer = nil
            try? FileManager.default.removeItem(at: url)
            throw CGPreflightScreenCaptureAccess() ? error : RecorderError.screenPermission
        }
        self.stream = stream

        micRecorder = nil
        if recordMic {
            let micURL = outputDir.appendingPathComponent(url.deletingPathExtension().lastPathComponent + "-mic.m4a")
            micRecorder = try AVAudioRecorder(url: micURL, settings: [
                AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 48_000, AVNumberOfChannelsKey: 1])
            micRecorder?.record()
        }
        startCursorLogging()
        isRecording = true
    }

    func stop() async throws -> Result {
        cursorTimer?.invalidate()
        if let m = clickMonitor { NSEvent.removeMonitor(m) }
        try await stream?.stopCapture()
        micRecorder?.stop()
        videoInput?.markAsFinished(); audioInput?.markAsFinished()
        isRecording = false
        guard let writer, sessionStarted else {
            self.writer?.cancelWriting()
            throw RecorderError.notRecording
        }
        await writer.finishWriting()
        if writer.status != .completed { throw writer.error ?? RecorderError.notRecording }
        let url = writer.outputURL
        return Result(videoURL: url, micURL: micRecorder?.url, cursor: cursor)
    }

    private func normalized(_ p: NSPoint) -> (Double, Double) {
        // AppKit global coords are bottom-left; convert to top-left normalized within capture rect.
        let screenH = NSScreen.screens.first?.frame.height ?? captureRect.height
        let topLeftY = screenH - p.y
        return ((p.x - captureRect.minX) / captureRect.width, (topLeftY - captureRect.minY) / captureRect.height)
    }

    private func startCursorLogging() {
        cursor = CursorTrack()
        startDate = Date()
        cursorTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30, repeats: true) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let (x, y) = self.normalized(NSEvent.mouseLocation)
                self.elapsed = Date().timeIntervalSince(self.startDate)
                self.cursor.samples.append(CursorSample(t: self.elapsed, x: x, y: y))
            }
        }
        clickMonitor = NSEvent.addGlobalMonitorForEvents(matching: [.leftMouseDown, .rightMouseDown]) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                let (x, y) = self.normalized(NSEvent.mouseLocation)
                self.cursor.clicks.append(ClickEvent(t: Date().timeIntervalSince(self.startDate), x: x, y: y))
            }
        }
    }
}

extension ScreenRecorder: SCStreamOutput {
    nonisolated func stream(_ stream: SCStream, didOutputSampleBuffer sb: CMSampleBuffer, of type: SCStreamOutputType) {
        guard sb.isValid else { return }
        Task { @MainActor in self.append(sb, type: type) }
    }

    private func append(_ sb: CMSampleBuffer, type: SCStreamOutputType) {
        guard let writer, writer.status == .writing else { return }
        if type == .screen {
            // Skip idle/blank frames that ScreenCaptureKit emits without image data.
            guard let attachments = CMSampleBufferGetSampleAttachmentsArray(sb, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
                  let raw = attachments.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete else { return }
            if !sessionStarted { writer.startSession(atSourceTime: sb.presentationTimeStamp); sessionStarted = true }
            if videoInput?.isReadyForMoreMediaData == true { videoInput?.append(sb) }
        } else if type == .audio, sessionStarted, audioInput?.isReadyForMoreMediaData == true {
            audioInput?.append(sb)
        }
    }
}
