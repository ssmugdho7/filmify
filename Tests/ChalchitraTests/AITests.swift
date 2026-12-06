import Foundation
import Testing
@testable import Chalchitra

@Suite struct AITests {
    @Test func longBanglaFitsGoogleByteLimit() {
        let text = String(repeating: "আমি বাংলায় কথা বলি। ", count: 400)
        let parts = ChunkedVoiceProvider.split(text, limit: .utf8Bytes(4_500))
        #expect(parts.count > 1)
        #expect(parts.allSatisfy { $0.utf8.count <= 4_500 })
        #expect(parts.joined().filter { !$0.isWhitespace } == text.filter { !$0.isWhitespace })
    }

    @Test func hugeWordIsHardCut() {
        let parts = ChunkedVoiceProvider.split(String(repeating: "x", count: 9_000), limit: .characters(4_000))
        #expect(parts.map(\.count) == [4_000, 4_000, 1_000])
    }

    @Test func shortTextIsOneRequest() {
        #expect(ChunkedVoiceProvider.split("  Hello there.  ", limit: .characters(4_000)) == ["Hello there."])
    }

    @Test func errorMessagesExplainCommonFailures() {
        let anthropic = #"{"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}"#
        let text = AIError.http("Claude", 401, anthropic).localizedDescription
        #expect(text.contains("API key was rejected") && text.contains("invalid x-api-key"))
        let eleven = #"{"detail":{"status":"quota_exceeded","message":"You have 12 credits remaining"}}"#
        #expect(AIError.http("ElevenLabs", 429, eleven).localizedDescription.contains("12 credits remaining"))
    }

    @Test func retryPolicy() {
        for code in [408, 409, 429, 500, 502, 503, 529] { #expect(HTTP.isRetryable(code)) }
        for code in [400, 401, 402, 403, 404, 413] { #expect(!HTTP.isRetryable(code)) }
    }
}
