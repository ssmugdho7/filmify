import Foundation
import AVFoundation
import WhisperKit

enum CaptionLanguage: String, CaseIterable, Identifiable, Codable {
    case bangla = "bn", english = "en", auto
    var id: String { rawValue }
}

protocol Transcriber {
    func transcribeWords(audioURL: URL, language: CaptionLanguage,
                         progress: @escaping (Double) -> Void) async throws -> [CaptionWord]
}

/// On-device transcription with Whisper (via WhisperKit / Core ML). Free and offline after the model downloads.
final class WhisperTranscriber: Transcriber {
    private var pipe: WhisperKit?
    let modelName: String

    init(modelName: String = "openai_whisper-large-v3-v20240930_turbo") {
        self.modelName = modelName
    }

    private func loadPipe() async throws -> WhisperKit {
        if let pipe { return pipe }
        let p = try await WhisperKit(WhisperKitConfig(model: modelName))
        pipe = p
        return p
    }

    func transcribeWords(audioURL: URL, language: CaptionLanguage,
                         progress: @escaping (Double) -> Void) async throws -> [CaptionWord] {
        let wavURL = try await AudioExtractor.extractMono16k(from: audioURL)
        progress(0.1)
        let pipe = try await loadPipe()
        progress(0.3)
        var options = DecodingOptions(wordTimestamps: true, chunkingStrategy: .vad)
        options.language = language == .auto ? nil : language.rawValue
        options.detectLanguage = language == .auto
        let results = try await pipe.transcribe(audioPath: wavURL.path, decodeOptions: options)
        progress(1)
        return results.flatMap(\.segments).flatMap { seg -> [CaptionWord] in
            (seg.words ?? []).map {
                CaptionWord(text: $0.word.trimmingCharacters(in: .whitespaces),
                            start: Double($0.start), end: Double($0.end))
            }
        }.filter { !$0.text.isEmpty }
    }
}

enum AudioExtractor {
    /// Exports the audio track of any media file to a temporary .m4a; WhisperKit resamples internally.
    static func extractMono16k(from url: URL) async throws -> URL {
        let asset = AVURLAsset(url: url)
        let out = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString).appendingPathExtension("m4a")
        guard let export = AVAssetExportSession(asset: asset, presetName: AVAssetExportPresetAppleM4A) else {
            throw NSError(domain: "Chalchitra", code: 1, userInfo: [NSLocalizedDescriptionKey: "Cannot read audio"])
        }
        export.outputURL = out
        export.outputFileType = .m4a
        await export.export()
        if let error = export.error { throw error }
        return out
    }
}
