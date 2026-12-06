import Foundation
import SwiftUI

/// Everything a user can plug an API key into. Keys live in the Keychain; the rest in UserDefaults.
enum ProviderID: String, Codable, CaseIterable, Identifiable {
    case elevenLabs, openAI, anthropic, gemini, googleTTS, groq, openAICompatible
    var id: String { rawValue }

    var displayName: String {
        switch self {
        case .elevenLabs: "ElevenLabs"
        case .openAI: "OpenAI (ChatGPT)"
        case .anthropic: "Anthropic (Claude)"
        case .gemini: "Google Gemini"
        case .googleTTS: "Google Cloud Text-to-Speech"
        case .groq: "Groq"
        case .openAICompatible: "Custom (OpenAI-compatible)"
        }
    }

    var capabilities: Set<AICapability> {
        switch self {
        case .elevenLabs: [.voice, .transcription]
        case .openAI: [.voice, .transcription, .text]
        case .anthropic: [.text]
        case .gemini: [.text]
        case .googleTTS: [.voice]
        case .groq: [.transcription, .text]
        case .openAICompatible: [.voice, .transcription, .text]
        }
    }

    var defaultBaseURL: String {
        switch self {
        case .elevenLabs: "https://api.elevenlabs.io"
        case .openAI: "https://api.openai.com/v1"
        case .anthropic: "https://api.anthropic.com"
        case .gemini: "https://generativelanguage.googleapis.com/v1beta"
        case .googleTTS: "https://texttospeech.googleapis.com/v1"
        case .groq: "https://api.groq.com/openai/v1"
        case .openAICompatible: "http://localhost:11434/v1"   // e.g. Ollama, OpenRouter, DeepSeek, LM Studio
        }
    }

    /// Defaults are editable in Settings, and "Fetch models" lists what the account can use.
    var defaultModels: [AICapability: String] {
        switch self {
        case .elevenLabs: [.voice: "eleven_v4", .transcription: "scribe_v3"]
        case .openAI: [.voice: "gpt-4o-mini-tts", .transcription: "whisper-1", .text: "gpt-6.2-sol"]
        case .anthropic: [.text: "claude-opus-5-5"]
        case .gemini: [.text: "gemini-flash-latest"]
        case .googleTTS: [.voice: "bn-IN-Wavenet-A"]
        case .groq: [.transcription: "whisper-large-v3", .text: ""]
        case .openAICompatible: [.voice: "", .transcription: "", .text: ""]
        }
    }

    var keyHelpURL: URL? {
        switch self {
        case .elevenLabs: URL(string: "https://elevenlabs.io/app/settings/api-keys")
        case .openAI: URL(string: "https://platform.openai.com/api-keys")
        case .anthropic: URL(string: "https://platform.claude.com/settings/keys")
        case .gemini: URL(string: "https://aistudio.google.com/apikey")
        case .googleTTS: URL(string: "https://console.cloud.google.com/apis/credentials")
        case .groq: URL(string: "https://console.groq.com/keys")
        case .openAICompatible: nil
        }
    }

    var keyRequired: Bool { self != .openAICompatible }
}

enum AICapability: String, Codable, CaseIterable, Identifiable {
    case voice, transcription, text
    var id: String { rawValue }
}

struct ProviderConfig: Codable, Hashable {
    var baseURL: String
    var models: [AICapability: String]
}

/// Which engine handles each job. `nil` provider = built-in free engine (macOS voices / on-device Whisper).
struct AIRouting: Codable, Hashable {
    var voice: ProviderID? = nil
    var transcription: ProviderID? = nil
    var text: ProviderID? = nil

    subscript(_ c: AICapability) -> ProviderID? {
        get { switch c { case .voice: voice; case .transcription: transcription; case .text: text } }
        set { switch c { case .voice: voice = newValue; case .transcription: transcription = newValue; case .text: text = newValue } }
    }
}

@MainActor
final class AIProviderStore: ObservableObject {
    static let shared = AIProviderStore()

    @Published var configs: [ProviderID: ProviderConfig] { didSet { persist() } }
    @Published var routing: AIRouting { didSet { persist() } }

    private init() {
        let d = UserDefaults.standard
        configs = (d.data(forKey: "ai.configs").flatMap { try? JSONDecoder().decode([ProviderID: ProviderConfig].self, from: $0) }) ?? [:]
        routing = (d.data(forKey: "ai.routing").flatMap { try? JSONDecoder().decode(AIRouting.self, from: $0) })
            ?? AIRouting(voice: Keychain.get(ProviderID.googleTTS.keychainKey) != nil ? .googleTTS : nil)
    }

    private func persist() {
        UserDefaults.standard.set(try? JSONEncoder().encode(configs), forKey: "ai.configs")
        UserDefaults.standard.set(try? JSONEncoder().encode(routing), forKey: "ai.routing")
    }

    func config(_ p: ProviderID) -> ProviderConfig {
        var c = configs[p] ?? ProviderConfig(baseURL: p.defaultBaseURL, models: [:])
        for (cap, m) in p.defaultModels where (c.models[cap] ?? "").isEmpty { c.models[cap] = m }
        return c
    }

    func setConfig(_ p: ProviderID, _ c: ProviderConfig) { configs[p] = c }

    func key(_ p: ProviderID) -> String? { Keychain.get(p.keychainKey).flatMap { $0.isEmpty ? nil : $0 } }
    func setKey(_ p: ProviderID, _ k: String) { Keychain.set(k.trimmingCharacters(in: .whitespacesAndNewlines), for: p.keychainKey); objectWillChange.send() }

    func isReady(_ p: ProviderID) -> Bool { !p.keyRequired || key(p) != nil }

    func readyProviders(for c: AICapability) -> [ProviderID] {
        ProviderID.allCases.filter { $0.capabilities.contains(c) && isReady($0) }
    }

    // MARK: Factories

    func voiceProvider(_ p: ProviderID? = nil) -> VoiceProvider {
        guard let p = p ?? routing.voice, isReady(p) else { return SystemVoiceProvider() }
        let cfg = config(p), key = self.key(p) ?? ""
        switch p {
        case .elevenLabs: return ElevenLabsVoiceProvider(apiKey: key, model: cfg.models[.voice] ?? "eleven_v4", baseURL: cfg.baseURL)
        case .googleTTS: return GoogleTTSProvider(apiKey: key)
        case .openAI, .openAICompatible:
            return OpenAIVoiceProvider(name: p.displayName, apiKey: key, baseURL: cfg.baseURL, model: cfg.models[.voice] ?? "")
        default: return SystemVoiceProvider()
        }
    }

    func transcriber(_ p: ProviderID? = nil) -> Transcriber {
        guard let p = p ?? routing.transcription, isReady(p) else { return WhisperTranscriber() }
        let cfg = config(p), key = self.key(p) ?? ""
        switch p {
        case .elevenLabs: return ElevenLabsTranscriber(apiKey: key, model: cfg.models[.transcription] ?? "scribe_v3", baseURL: cfg.baseURL)
        case .openAI, .groq, .openAICompatible:
            return OpenAITranscriber(apiKey: key, baseURL: cfg.baseURL, model: cfg.models[.transcription] ?? "whisper-1")
        default: return WhisperTranscriber()
        }
    }

    /// Text model for script writing, translation, titles. `nil` when no provider is set up.
    func textModel(_ p: ProviderID? = nil) -> TextModel? {
        guard let p = p ?? routing.text ?? readyProviders(for: .text).first, isReady(p) else { return nil }
        let cfg = config(p), key = self.key(p) ?? "", model = cfg.models[.text] ?? ""
        switch p {
        case .anthropic: return AnthropicTextModel(apiKey: key, model: model, baseURL: cfg.baseURL)
        case .gemini: return GeminiTextModel(apiKey: key, model: model, baseURL: cfg.baseURL)
        case .openAI, .groq, .openAICompatible: return OpenAITextModel(apiKey: key, baseURL: cfg.baseURL, model: model)
        default: return nil
        }
    }
}

extension ProviderID { var keychainKey: String { self == .googleTTS ? "googleTTS" : "ai.\(rawValue)" } }

// MARK: - Shared HTTP helpers

enum AIError: LocalizedError {
    case http(String, Int, String)
    case badResponse(String)
    case notConfigured(String)
    var errorDescription: String? {
        switch self {
        case .http(let p, let code, let body): "\(p) returned HTTP \(code): \(body.prefix(400))"
        case .badResponse(let p): "\(p) returned a response Chalchitra could not read."
        case .notConfigured(let what): "Set up \(what) in Settings › AI Providers first."
        }
    }
}

enum HTTP {
    static func json(_ url: URL, method: String = "POST", headers: [String: String], body: Any?, provider: String,
                     timeout: TimeInterval = 120) async throws -> (Data, [String: Any]) {
        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.httpMethod = method
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else { throw AIError.http(provider, code, String(data: data, encoding: .utf8) ?? "") }
        let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return (data, obj)
    }

    /// multipart/form-data upload (for speech-to-text endpoints).
    static func multipart(_ url: URL, headers: [String: String], fields: [(String, String)], fileField: String,
                          fileURL: URL, provider: String) async throws -> [String: Any] {
        let boundary = "chalchitra-\(UUID().uuidString)"
        var body = Data()
        func add(_ s: String) { body.append(Data(s.utf8)) }
        for (k, v) in fields {
            add("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(k)\"\r\n\r\n\(v)\r\n")
        }
        add("--\(boundary)\r\nContent-Disposition: form-data; name=\"\(fileField)\"; filename=\"\(fileURL.lastPathComponent)\"\r\n")
        add("Content-Type: application/octet-stream\r\n\r\n")
        body.append(try Data(contentsOf: fileURL))
        add("\r\n--\(boundary)--\r\n")
        var req = URLRequest(url: url, timeoutInterval: 600)
        req.httpMethod = "POST"
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let (data, resp) = try await URLSession.shared.upload(for: req, from: body)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else { throw AIError.http(provider, code, String(data: data, encoding: .utf8) ?? "") }
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw AIError.badResponse(provider) }
        return obj
    }

    static func download(_ url: URL, headers: [String: String], body: Any, provider: String, ext: String) async throws -> URL {
        var req = URLRequest(url: url, timeoutInterval: 300)
        req.httpMethod = "POST"
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let (data, resp) = try await URLSession.shared.data(for: req)
        let code = (resp as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else { throw AIError.http(provider, code, String(data: data, encoding: .utf8) ?? "") }
        let out = GeneratedMedia.newURL(ext: ext)
        try data.write(to: out)
        return out
    }
}

/// Lists model ids an API key can use, so users can pick instead of typing.
enum ModelLister {
    static func list(_ p: ProviderID, key: String, baseURL: String) async throws -> [String] {
        switch p {
        case .anthropic:
            let (_, o) = try await HTTP.json(URL(string: "\(baseURL)/v1/models?limit=100")!, method: "GET",
                                             headers: ["x-api-key": key, "anthropic-version": AnthropicTextModel.apiVersion],
                                             body: nil, provider: p.displayName)
            return (o["data"] as? [[String: Any]] ?? []).compactMap { $0["id"] as? String }
        case .gemini:
            let (_, o) = try await HTTP.json(URL(string: "\(baseURL)/models?pageSize=200")!, method: "GET",
                                             headers: ["x-goog-api-key": key], body: nil, provider: p.displayName)
            return (o["models"] as? [[String: Any]] ?? []).compactMap { ($0["name"] as? String)?.replacingOccurrences(of: "models/", with: "") }
        case .elevenLabs:
            var req = URLRequest(url: URL(string: "\(baseURL)/v1/models")!)
            req.setValue(key, forHTTPHeaderField: "xi-api-key")
            let (data, _) = try await URLSession.shared.data(for: req)
            let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] ?? []
            return arr.compactMap { $0["model_id"] as? String } + ["scribe_v3", "scribe_v2"]
        case .googleTTS:
            return try await GoogleTTSProvider(apiKey: key).voices().map(\.id)
        case .openAI, .groq, .openAICompatible:
            var headers: [String: String] = [:]
            if !key.isEmpty { headers["Authorization"] = "Bearer \(key)" }
            let (_, o) = try await HTTP.json(URL(string: "\(baseURL)/models")!, method: "GET", headers: headers, body: nil, provider: p.displayName)
            return (o["data"] as? [[String: Any]] ?? []).compactMap { $0["id"] as? String }.sorted()
        }
    }
}
