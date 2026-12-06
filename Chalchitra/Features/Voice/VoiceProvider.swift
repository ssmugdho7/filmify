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
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString).appendingPathExtension("caf")

        return try await withCheckedThrowingContinuation { cont in
            var file: AVAudioFile?
            var finished = false
            synth.write(utterance) { buffer in
                guard let pcm = buffer as? AVAudioPCMBuffer else { return }
                if pcm.frameLength == 0 {
                    if !finished { finished = true; cont.resume(returning: url) }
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
                    if !finished { finished = true; cont.resume(throwing: error) }
                }
            }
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
        var comps = URLComponents(string: "https://texttospeech.googleapis.com/v1/text:synthesize")!
        comps.queryItems = [URLQueryItem(name: "key", value: apiKey)]
        var req = URLRequest(url: comps.url!)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body: [String: Any] = [
            "input": ["text": text],
            "voice": ["languageCode": voice.languageCode, "name": voice.id],
            "audioConfig": ["audioEncoding": "LINEAR16", "speakingRate": rate, "sampleRateHertz": 24000],
        ]
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard (resp as? HTTPURLResponse)?.statusCode == 200,
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any],
              let b64 = json["audioContent"] as? String,
              let audio = Data(base64Encoded: b64) else {
            throw NSError(domain: "Chalchitra", code: 2, userInfo: [NSLocalizedDescriptionKey:
                "Google TTS failed: \(String(data: data, encoding: .utf8) ?? "")"])
        }
        let url = FileManager.default.temporaryDirectory
            .appendingPathComponent(UUID().uuidString).appendingPathExtension("wav")
        try audio.write(to: url)
        return url
    }
}
