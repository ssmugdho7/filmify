import Foundation
import AVFoundation

struct VoiceOption: Identifiable, Hashable {
    var id: String        // provider-specific voice id
    var name: String
    var languageCode: String
}

protocol VoiceProvider {
    var displayName: String { get }
    func voices() async throws -> [VoiceOption]
    /// Renders speech to an audio file and returns its URL.
    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL
}

/// Free voices built into macOS. Good English; Bangla depends on voices installed on the Mac.
final class SystemVoiceProvider: NSObject, VoiceProvider {
    let displayName = "macOS voices"
    private let synth = AVSpeechSynthesizer()

    func voices() async throws -> [VoiceOption] {
        AVSpeechSynthesisVoice.speechVoices()
            .filter { $0.language.hasPrefix("en") || $0.language.hasPrefix("bn") }
            .map { VoiceOption(id: $0.identifier, name: $0.name, languageCode: $0.language) }
    }

    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL {
        let utterance = AVSpeechUtterance(string: text)
        utterance.voice = AVSpeechSynthesisVoice(identifier: voice.id)
        utterance.rate = Float(rate) * AVSpeechUtteranceDefaultSpeechRate
        let url = GeneratedMedia.newURL(ext: "caf")

        return try await withCheckedThrowingContinuation { cont in
            var file: AVAudioFile?
            var finished = false
            synth.write(utterance) { buffer in
                guard !finished, let pcm = buffer as? AVAudioPCMBuffer else { return }
                if pcm.frameLength == 0 {
                    finished = true
                    // Close the file before handing it on, so its header and length are complete.
                    let wrote = file != nil
                    file = nil
                    if wrote { cont.resume(returning: url) }
                    else { cont.resume(throwing: VoiceError.noAudio(voice.name)) }
                    return
                }
                do {
                    if file == nil {
                        file = try AVAudioFile(forWriting: url, settings: pcm.format.settings,
                                               commonFormat: pcm.format.commonFormat,
                                               interleaved: pcm.format.isInterleaved)
                    }
                    try file?.write(from: pcm)
                } catch {
                    finished = true
                    file = nil
                    cont.resume(throwing: error)
                }
            }
        }
    }
}

enum VoiceError: LocalizedError {
    case noAudio(String)
    var errorDescription: String? {
        switch self {
        case .noAudio(let name):
            return "The voice \"\(name)\" produced no audio. It may not be installed: add it in System Settings › " +
                "Accessibility › Spoken Content › System Voice › Manage Voices, or pick another voice."
        }
    }
}

/// Google Cloud Text-to-Speech (REST). Has natural Bangla voices (bn-IN). Needs an API key in Settings.
final class GoogleTTSProvider: VoiceProvider {
    let displayName = "Google Cloud TTS"
    var apiKey: String

    init(apiKey: String) { self.apiKey = apiKey }

    func voices() async throws -> [VoiceOption] {
        [
            VoiceOption(id: "bn-IN-Wavenet-A", name: "Bangla Female (Wavenet)", languageCode: "bn-IN"),
            VoiceOption(id: "bn-IN-Wavenet-B", name: "Bangla Male (Wavenet)", languageCode: "bn-IN"),
            VoiceOption(id: "en-US-Neural2-F", name: "English Female (Neural2)", languageCode: "en-US"),
            VoiceOption(id: "en-US-Neural2-D", name: "English Male (Neural2)", languageCode: "en-US"),
        ]
    }

    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL {
        let body: [String: Any] = [
            "input": ["text": text],
            "voice": ["languageCode": voice.languageCode, "name": voice.id],
            "audioConfig": ["audioEncoding": "LINEAR16", "speakingRate": rate, "sampleRateHertz": 24000],
        ]
        let (_, json) = try await HTTP.json(URL(string: "https://texttospeech.googleapis.com/v1/text:synthesize")!,
                                            headers: ["x-goog-api-key": apiKey], body: body, provider: displayName)
        guard let b64 = json["audioContent"] as? String, let audio = Data(base64Encoded: b64) else {
            throw AIError.badResponse(displayName)
        }
        let url = GeneratedMedia.newURL(ext: "wav")
        try audio.write(to: url)
        return url
    }
}
