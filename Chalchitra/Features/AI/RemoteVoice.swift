import Foundation

/// ElevenLabs text-to-speech. `eleven_v4` covers Bangla and English; voice cloning is done in the
/// ElevenLabs dashboard and cloned voices then show up in the voice list here.
final class ElevenLabsVoiceProvider: VoiceProvider {
    let displayName = "ElevenLabs"
    let apiKey: String, model: String, baseURL: String

    init(apiKey: String, model: String, baseURL: String) { self.apiKey = apiKey; self.model = model; self.baseURL = baseURL }

    func voices() async throws -> [VoiceOption] {
        var req = URLRequest(url: URL(string: "\(baseURL)/v1/voices")!)
        req.setValue(apiKey, forHTTPHeaderField: "xi-api-key")
        let (data, resp) = try await URLSession.shared.data(for: req)
        guard (resp as? HTTPURLResponse)?.statusCode == 200 else {
            throw AIError.http(displayName, (resp as? HTTPURLResponse)?.statusCode ?? 0, String(data: data, encoding: .utf8) ?? "")
        }
        let obj = (try JSONSerialization.jsonObject(with: data) as? [String: Any])?["voices"] as? [[String: Any]] ?? []
        return obj.compactMap { v in
            guard let id = v["voice_id"] as? String, let name = v["name"] as? String else { return nil }
            let cat = (v["category"] as? String).map { " · \($0)" } ?? ""
            return VoiceOption(id: id, name: "\(name)\(cat)", languageCode: "multi")
        }
    }

    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL {
        let url = URL(string: "\(baseURL)/v1/text-to-speech/\(voice.id)?output_format=mp3_44100_128")!
        var body: [String: Any] = ["text": text, "model_id": model]
        if rate != 1 { body["voice_settings"] = ["speed": min(max(rate, 0.7), 1.2)] }
        return try await HTTP.download(url, headers: ["xi-api-key": apiKey, "Accept": "audio/mpeg"], body: body,
                                       provider: displayName, ext: "mp3")
    }
}

/// OpenAI `/audio/speech`, also used for any OpenAI-compatible server that implements it.
final class OpenAIVoiceProvider: VoiceProvider {
    let displayName: String
    let apiKey: String, baseURL: String, model: String

    init(name: String, apiKey: String, baseURL: String, model: String) {
        displayName = name; self.apiKey = apiKey; self.baseURL = baseURL; self.model = model
    }

    func voices() async throws -> [VoiceOption] {
        ["marin", "cedar", "alloy", "ash", "ballad", "coral", "echo", "fable", "nova", "onyx", "sage", "shimmer", "verse"]
            .map { VoiceOption(id: $0, name: $0.capitalized, languageCode: "multi") }
    }

    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL {
        guard !model.isEmpty else { throw AIError.notConfigured("a voice model for \(displayName)") }
        var headers: [String: String] = [:]
        if !apiKey.isEmpty { headers["Authorization"] = "Bearer \(apiKey)" }
        return try await HTTP.download(URL(string: "\(baseURL)/audio/speech")!, headers: headers,
                                       body: ["model": model, "input": text, "voice": voice.id, "response_format": "wav", "speed": rate],
                                       provider: displayName, ext: "wav")
    }
}

// MARK: - Cloud transcription

/// ElevenLabs Scribe speech-to-text with word timestamps.
final class ElevenLabsTranscriber: Transcriber {
    let apiKey: String, model: String, baseURL: String
    init(apiKey: String, model: String, baseURL: String) { self.apiKey = apiKey; self.model = model; self.baseURL = baseURL }

    func transcribeWords(audioURL: URL, language: CaptionLanguage, progress: @escaping (Double) -> Void) async throws -> [CaptionWord] {
        let audio = try await AudioExtractor.extractMono16k(from: audioURL)
        progress(0.2)
        var fields = [("model_id", model), ("timestamps_granularity", "word")]
        if language != .auto { fields.append(("language_code", language == .bangla ? "ben" : "eng")) }
        let obj = try await HTTP.multipart(URL(string: "\(baseURL)/v1/speech-to-text")!, headers: ["xi-api-key": apiKey],
                                           fields: fields, fileField: "file", fileURL: audio, provider: "ElevenLabs")
        progress(1)
        return (obj["words"] as? [[String: Any]] ?? []).compactMap { w in
            guard (w["type"] as? String ?? "word") == "word", let t = w["text"] as? String,
                  let s = (w["start"] as? NSNumber)?.doubleValue, let e = (w["end"] as? NSNumber)?.doubleValue else { return nil }
            return CaptionWord(text: t.trimmingCharacters(in: .whitespaces), start: s, end: e)
        }
    }
}

/// OpenAI-style `/audio/transcriptions` with word timestamps (OpenAI, Groq, and compatible servers).
/// Note: these APIs limit uploads to about 25 MB, roughly 25 minutes of audio.
final class OpenAITranscriber: Transcriber {
    let apiKey: String, baseURL: String, model: String
    init(apiKey: String, baseURL: String, model: String) { self.apiKey = apiKey; self.baseURL = baseURL; self.model = model }

    func transcribeWords(audioURL: URL, language: CaptionLanguage, progress: @escaping (Double) -> Void) async throws -> [CaptionWord] {
        guard !model.isEmpty else { throw AIError.notConfigured("a transcription model") }
        let audio = try await AudioExtractor.extractMono16k(from: audioURL)
        progress(0.2)
        var fields = [("model", model), ("response_format", "verbose_json"), ("timestamp_granularities[]", "word")]
        if language != .auto { fields.append(("language", language.rawValue)) }
        var headers: [String: String] = [:]
        if !apiKey.isEmpty { headers["Authorization"] = "Bearer \(apiKey)" }
        let obj = try await HTTP.multipart(URL(string: "\(baseURL)/audio/transcriptions")!, headers: headers,
                                           fields: fields, fileField: "file", fileURL: audio, provider: "Transcription")
        progress(1)
        return (obj["words"] as? [[String: Any]] ?? []).compactMap { w in
            guard let t = w["word"] as? String, let s = (w["start"] as? NSNumber)?.doubleValue,
                  let e = (w["end"] as? NSNumber)?.doubleValue else { return nil }
            return CaptionWord(text: t.trimmingCharacters(in: .whitespaces), start: s, end: e)
        }
    }
}
