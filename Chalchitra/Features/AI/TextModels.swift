import Foundation

/// A chat/text model used for writing scripts, translating captions and suggesting titles.
protocol TextModel {
    var displayName: String { get }
    func complete(system: String, prompt: String, maxTokens: Int) async throws -> String
}

/// Claude via the Messages API (raw HTTPS; there is no official Swift SDK).
struct AnthropicTextModel: TextModel {
    static let apiVersion = "2026-10-21"
    /// Models that accept server-side refusal fallbacks.
    private static let fallbackModels: Set<String> = ["claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5"]
    let apiKey: String, model: String, baseURL: String
    var displayName: String { "Claude (\(model))" }

    func complete(system: String, prompt: String, maxTokens: Int) async throws -> String {
        var headers = ["x-api-key": apiKey, "anthropic-version": Self.apiVersion]
        var body: [String: Any] = [
            "model": model, "max_tokens": maxTokens, "system": system,
            "messages": [["role": "user", "content": prompt]],
        ]
        if Self.fallbackModels.contains(model) {
            headers["anthropic-beta"] = "server-side-fallback-2026-07-01"
            body["fallbacks"] = "default"
        }
        let (_, obj) = try await HTTP.json(URL(string: "\(baseURL)/v1/messages")!, headers: headers, body: body,
                                           provider: "Claude", timeout: 600)
        if obj["stop_reason"] as? String == "refusal" {
            let why = (obj["stop_details"] as? [String: Any])?["explanation"] as? String ?? ""
            throw AIError.http("Claude", 200, "The request was declined. \(why)")
        }
        let text = (obj["content"] as? [[String: Any]] ?? []).filter { $0["type"] as? String == "text" }
            .compactMap { $0["text"] as? String }.joined()
        guard !text.isEmpty else { throw AIError.badResponse("Claude") }
        return text
    }
}

/// OpenAI Chat Completions, also used for Groq, OpenRouter, DeepSeek, Ollama, LM Studio and similar.
struct OpenAITextModel: TextModel {
    let apiKey: String, baseURL: String, model: String
    var displayName: String { model }

    func complete(system: String, prompt: String, maxTokens: Int) async throws -> String {
        guard !model.isEmpty else { throw AIError.notConfigured("a text model") }
        var headers: [String: String] = [:]
        if !apiKey.isEmpty { headers["Authorization"] = "Bearer \(apiKey)" }
        let body: [String: Any] = [
            "model": model, "max_completion_tokens": maxTokens,
            "messages": [["role": "system", "content": system], ["role": "user", "content": prompt]],
        ]
        let (_, obj) = try await HTTP.json(URL(string: "\(baseURL)/chat/completions")!, headers: headers, body: body,
                                           provider: model, timeout: 600)
        guard let msg = ((obj["choices"] as? [[String: Any]])?.first?["message"] as? [String: Any])?["content"] as? String
        else { throw AIError.badResponse(model) }
        return msg
    }
}

/// Google Gemini `generateContent`.
struct GeminiTextModel: TextModel {
    let apiKey: String, model: String, baseURL: String
    var displayName: String { "Gemini (\(model))" }

    func complete(system: String, prompt: String, maxTokens: Int) async throws -> String {
        let body: [String: Any] = [
            "systemInstruction": ["parts": [["text": system]]],
            "contents": [["role": "user", "parts": [["text": prompt]]]],
            "generationConfig": ["maxOutputTokens": maxTokens],
        ]
        let (_, obj) = try await HTTP.json(URL(string: "\(baseURL)/models/\(model):generateContent")!,
                                           headers: ["x-goog-api-key": apiKey], body: body, provider: "Gemini", timeout: 600)
        let parts = (((obj["candidates"] as? [[String: Any]])?.first?["content"] as? [String: Any])?["parts"] as? [[String: Any]]) ?? []
        let text = parts.compactMap { $0["text"] as? String }.joined()
        guard !text.isEmpty else { throw AIError.badResponse("Gemini") }
        return text
    }
}

/// Ready-made prompts for the video workflows.
enum AIWriter {
    enum Tone: String, CaseIterable, Identifiable { case educational, energetic, storytelling, promotional, funny; var id: String { rawValue } }

    static func script(_ m: TextModel, topic: String, language: AppLanguage, seconds: Int, platform: String, tone: Tone) async throws -> String {
        let lang = language == .bn ? "Bangla (বাংলা), natural spoken Bangladeshi style" : "English"
        let words = max(seconds * 140 / 60, 20)
        return try await m.complete(
            system: "You write voice-over scripts for short videos. Output only the script text that will be spoken, with no headings, stage directions, emojis or markdown. Separate scenes with one blank line. Each scene is one or two short sentences that work as on-screen captions.",
            prompt: "Write a \(tone.rawValue) \(platform) video script in \(lang) about: \(topic)\nTarget length: about \(seconds) seconds (~\(words) words). Start with a strong hook in the first scene and end with a short call to action.",
            maxTokens: 4000)
        .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Translates caption lines while keeping one output line per input line.
    static func translate(_ m: TextModel, lines: [String], to language: AppLanguage) async throws -> [String] {
        let target = language == .bn ? "Bangla (বাংলা)" : "English"
        let numbered = lines.enumerated().map { "\($0.offset + 1). \($0.element)" }.joined(separator: "\n")
        let out = try await m.complete(
            system: "You translate video captions. Keep them short and natural for on-screen reading. Reply with exactly one numbered line per input line, in the same order, and nothing else.",
            prompt: "Translate into \(target):\n\(numbered)", maxTokens: 8000)
        let parsed = out.split(separator: "\n").map { line -> String in
            let s = String(line).trimmingCharacters(in: .whitespaces)
            if let dot = s.firstIndex(of: "."), s[..<dot].allSatisfy(\.isNumber) { return String(s[s.index(after: dot)...]).trimmingCharacters(in: .whitespaces) }
            return s
        }.filter { !$0.isEmpty }
        return parsed.count == lines.count ? parsed : lines
    }

    static func titlesAndHashtags(_ m: TextModel, transcript: String, platform: String, language: AppLanguage) async throws -> String {
        try await m.complete(
            system: "You are a social media editor. Be concise. Plain text only.",
            prompt: "For this \(platform) video, suggest 5 title options, a 2-sentence description, and 12 hashtags. Language: \(language == .bn ? "Bangla with some English hashtags" : "English").\n\nTranscript:\n\(transcript.prefix(6000))",
            maxTokens: 2000)
    }
}
