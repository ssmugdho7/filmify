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

    /// Keychain reads are cached; views ask for keys on every redraw.
    private var keyCache: [ProviderID: String] = [:]

    func key(_ p: ProviderID) -> String? {
        if let k = keyCache[p] { return k.isEmpty ? nil : k }
        let k = Keychain.get(p.keychainKey) ?? ""
        keyCache[p] = k
        return k.isEmpty ? nil : k
    }

    func setKey(_ p: ProviderID, _ k: String) {
        let clean = k.trimmingCharacters(in: .whitespacesAndNewlines)
        Keychain.set(clean, for: p.keychainKey)
        keyCache[p] = clean
        // Removing a key also stops routing jobs to that provider.
        if clean.isEmpty && p.keyRequired { for c in AICapability.allCases where routing[c] == p { routing[c] = nil } }
        objectWillChange.send()
    }

    /// Keyed providers need a key; the custom OpenAI-compatible endpoint counts once it has been saved in Settings.
    func isReady(_ p: ProviderID) -> Bool {
        p.keyRequired ? key(p) != nil : !(configs[p]?.baseURL ?? "").isEmpty
    }

    func readyProviders(for c: AICapability) -> [ProviderID] {
        ProviderID.allCases.filter { $0.capabilities.contains(c) && isReady($0) }
    }

    // MARK: Factories

    func voiceProvider(_ p: ProviderID? = nil) -> VoiceProvider {
        guard let p = p ?? routing.voice, isReady(p) else { return SystemVoiceProvider() }
        let cfg = config(p), key = self.key(p) ?? ""
        switch p {
        case .elevenLabs:
            return ChunkedVoiceProvider(ElevenLabsVoiceProvider(apiKey: key, model: cfg.models[.voice] ?? "eleven_v4", baseURL: cfg.baseURL),
                                        limit: .characters(2_500))
        case .googleTTS:
            return ChunkedVoiceProvider(GoogleTTSProvider(apiKey: key), limit: .utf8Bytes(4_500))   // API limit is 5000 bytes
        case .openAI, .openAICompatible:
            return ChunkedVoiceProvider(OpenAIVoiceProvider(name: p.displayName, apiKey: key, baseURL: cfg.baseURL, model: cfg.models[.voice] ?? ""),
                                        limit: .characters(4_000))   // API limit is 4096 characters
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
    case network(String, String)
    var errorDescription: String? {
        switch self {
        case .http(let p, let code, let body):
            let detail = AIError.message(from: body)
            switch code {
            case 401: return "\(p): the API key was rejected. Check it in Settings › AI Providers. \(detail)"
            case 402: return "\(p): payment required. Your plan or credit balance does not cover this request. \(detail)"
            case 403: return "\(p): this key is not allowed to use that model or feature. \(detail)"
            case 404: return "\(p): not found. The model name or base URL may be wrong. \(detail)"
            case 413: return "\(p): the file or text is too large for this service. \(detail)"
            case 429: return "\(p): rate limit or quota reached. Wait a moment or check your plan. \(detail)"
            case 500...599: return "\(p) is having problems right now (HTTP \(code)). Try again shortly. \(detail)"
            default: return "\(p) returned HTTP \(code). \(detail)"
            }
        case .badResponse(let p): return "\(p) returned a response Chalchitra could not read."
        case .notConfigured(let what): return "Set up \(what) in Settings › AI Providers first."
        case .network(let p, let why): return "Could not reach \(p): \(why)"
        }
    }

    /// Pulls the human-readable message out of the usual JSON error shapes.
    static func message(from body: String) -> String {
        guard let obj = (try? JSONSerialization.jsonObject(with: Data(body.utf8))) as? [String: Any] else {
            return String(body.prefix(300))
        }
        if let e = obj["error"] as? [String: Any], let m = e["message"] as? String { return m }
        if let m = obj["error"] as? String { return m }
        if let d = obj["detail"] as? [String: Any], let m = d["message"] as? String { return m }   // ElevenLabs
        if let m = obj["detail"] as? String { return m }
        if let m = obj["message"] as? String { return m }
        return String(body.prefix(300))
    }
}

enum HTTP {
    /// Status codes worth retrying: timeouts, conflicts, rate limits, server errors and overload (529).
    static func isRetryable(_ code: Int) -> Bool { [408, 409, 425, 429].contains(code) || code >= 500 }

    /// Sends a request, retrying transient failures with exponential backoff (honours Retry-After).
    /// Non-2xx responses that are not retryable throw `AIError.http` with the provider's own message.
    static func send(_ req: URLRequest, provider: String, upload: Data? = nil, attempts: Int = 4) async throws -> Data {
        var delay: Double = 1
        for attempt in 1...attempts {
            try Task.checkCancellation()
            do {
                let (data, resp): (Data, URLResponse)
                if let upload { (data, resp) = try await URLSession.shared.upload(for: req, from: upload) }
                else { (data, resp) = try await URLSession.shared.data(for: req) }
                let http = resp as? HTTPURLResponse
                let code = http?.statusCode ?? 0
                if (200..<300).contains(code) { return data }
                if attempt < attempts, isRetryable(code) {
                    let wait = http?.value(forHTTPHeaderField: "Retry-After").flatMap(Double.init) ?? delay
                    try await Task.sleep(nanoseconds: UInt64(min(wait, 30) * 1_000_000_000))
                    delay *= 2
                    continue
                }
                throw AIError.http(provider, code, String(data: data, encoding: .utf8) ?? "")
            } catch let e as URLError where e.code != .cancelled {
                let transient: Set<URLError.Code> = [.timedOut, .networkConnectionLost, .notConnectedToInternet,
                                                      .cannotConnectToHost, .dnsLookupFailed, .cannotFindHost]
                guard attempt < attempts, transient.contains(e.code) else { throw AIError.network(provider, e.localizedDescription) }
                try await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
                delay *= 2
            }
        }
        throw AIError.badResponse(provider)
    }

    static func request(_ url: URL, method: String = "POST", headers: [String: String], timeout: TimeInterval) -> URLRequest {
        var req = URLRequest(url: url, timeoutInterval: timeout)
        req.httpMethod = method
        for (k, v) in headers { req.setValue(v, forHTTPHeaderField: k) }
        return req
    }

    static func json(_ url: URL, method: String = "POST", headers: [String: String], body: Any?, provider: String,
                     timeout: TimeInterval = 120) async throws -> (Data, [String: Any]) {
        var req = request(url, method: method, headers: headers, timeout: timeout)
        if let body {
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: body)
        }
        let data = try await send(req, provider: provider)
        let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] ?? [:]
        return (data, obj)
    }

    /// GET that returns a top-level JSON array (some providers list models that way).
    static func jsonArray(_ url: URL, headers: [String: String], provider: String) async throws -> [[String: Any]] {
        let data = try await send(request(url, method: "GET", headers: headers, timeout: 60), provider: provider)
        guard let arr = (try? JSONSerialization.jsonObject(with: data)) as? [[String: Any]] else { throw AIError.badResponse(provider) }
        return arr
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
        var req = request(url, headers: headers, timeout: 600)
        req.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let data = try await send(req, provider: provider, upload: body)
        guard let obj = try JSONSerialization.jsonObject(with: data) as? [String: Any] else { throw AIError.badResponse(provider) }
        return obj
    }

    static func download(_ url: URL, headers: [String: String], body: Any, provider: String, ext: String) async throws -> URL {
        var req = request(url, headers: headers, timeout: 300)
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONSerialization.data(withJSONObject: body)
        let data = try await send(req, provider: provider)
        guard !data.isEmpty else { throw AIError.badResponse(provider) }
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
            let arr = try await HTTP.jsonArray(URL(string: "\(baseURL)/v1/models")!, headers: ["xi-api-key": key], provider: p.displayName)
            return arr.compactMap { $0["model_id"] as? String } + ["scribe_v3", "scribe_v2"]
        case .googleTTS:
            let (_, o) = try await HTTP.json(URL(string: "https://texttospeech.googleapis.com/v1/voices")!, method: "GET",
                                             headers: ["x-goog-api-key": key], body: nil, provider: p.displayName)
            return (o["voices"] as? [[String: Any]] ?? []).compactMap { $0["name"] as? String }
                .filter { $0.hasPrefix("bn") || $0.hasPrefix("en") }.sorted()
        case .openAI, .groq, .openAICompatible:
            var headers: [String: String] = [:]
            if !key.isEmpty { headers["Authorization"] = "Bearer \(key)" }
            let (_, o) = try await HTTP.json(URL(string: "\(baseURL)/models")!, method: "GET", headers: headers, body: nil, provider: p.displayName)
            return (o["data"] as? [[String: Any]] ?? []).compactMap { $0["id"] as? String }.sorted()
        }
    }
}
