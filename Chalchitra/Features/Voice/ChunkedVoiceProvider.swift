import AVFoundation

/// Cloud text-to-speech APIs cap how much text one request may carry. This wrapper splits long text
/// at sentence boundaries, synthesizes each piece, and joins the audio into one file, so a long
/// voice-over works the same as a short one.
final class ChunkedVoiceProvider: VoiceProvider {
    enum Limit {
        case characters(Int)
        case utf8Bytes(Int)     // Bangla is 3 bytes per character in UTF-8, so byte limits bite early
        func fits(_ s: String) -> Bool {
            switch self {
            case .characters(let n): s.count <= n
            case .utf8Bytes(let n): s.utf8.count <= n
            }
        }
    }

    let base: VoiceProvider
    let limit: Limit
    var displayName: String { base.displayName }

    init(_ base: VoiceProvider, limit: Limit) { self.base = base; self.limit = limit }

    func voices() async throws -> [VoiceOption] { try await base.voices() }

    func synthesize(_ text: String, voice: VoiceOption, rate: Double) async throws -> URL {
        let pieces = Self.split(text, limit: limit)
        if pieces.count <= 1 { return try await base.synthesize(text, voice: voice, rate: rate) }
        var parts: [URL] = []
        for piece in pieces {
            try Task.checkCancellation()
            parts.append(try await base.synthesize(piece, voice: voice, rate: rate))
        }
        let joined = try await AudioJoiner.join(parts)
        for p in parts { try? FileManager.default.removeItem(at: p) }
        return joined
    }

    /// Splits on sentence ends (. ! ? । and line breaks), then on spaces, then hard-cuts as a last resort.
    static func split(_ text: String, limit: Limit) -> [String] {
        let trimmed = text.trimmingCharacters(in: .whitespacesAndNewlines)
        if limit.fits(trimmed) { return trimmed.isEmpty ? [] : [trimmed] }

        var sentences: [String] = []
        var current = ""
        for ch in trimmed {
            current.append(ch)
            if ".!?।\n".contains(ch) { sentences.append(current); current = "" }
        }
        if !current.isEmpty { sentences.append(current) }

        var out: [String] = []
        var chunk = ""
        func flush() {
            let c = chunk.trimmingCharacters(in: .whitespacesAndNewlines)
            if !c.isEmpty { out.append(c) }
            chunk = ""
        }
        for sentence in sentences {
            if limit.fits(chunk + sentence) { chunk += sentence; continue }
            flush()
            if limit.fits(sentence) { chunk = sentence; continue }
            // One very long sentence: break on spaces, then by characters.
            for word in sentence.split(separator: " ", omittingEmptySubsequences: false).map(String.init) {
                let candidate = chunk.isEmpty ? word : chunk + " " + word
                if limit.fits(candidate) { chunk = candidate; continue }
                flush()
                var w = word
                while !limit.fits(w) {
                    var cut = w.startIndex
                    while cut < w.endIndex, limit.fits(String(w[w.startIndex...cut])) { cut = w.index(after: cut) }
                    out.append(String(w[..<cut])); w = String(w[cut...])
                }
                chunk = w
            }
        }
        flush()
        return out
    }
}

/// Concatenates audio files back to back into one .m4a.
enum AudioJoiner {
    static func join(_ urls: [URL]) async throws -> URL {
        let comp = AVMutableComposition()
        guard let track = comp.addMutableTrack(withMediaType: .audio, preferredTrackID: kCMPersistentTrackID_Invalid) else {
            throw NSError(domain: "Chalchitra", code: 60, userInfo: [NSLocalizedDescriptionKey: "Could not join voice-over audio."])
        }
        var cursor = CMTime.zero
        for url in urls {
            let asset = AVURLAsset(url: url)
            guard let src = try await asset.loadTracks(withMediaType: .audio).first else { continue }
            let dur = try await asset.load(.duration)
            try track.insertTimeRange(CMTimeRange(start: .zero, duration: dur), of: src, at: cursor)
            cursor = cursor + dur
        }
        guard let session = AVAssetExportSession(asset: comp, presetName: AVAssetExportPresetAppleM4A) else {
            throw NSError(domain: "Chalchitra", code: 61, userInfo: [NSLocalizedDescriptionKey: "Could not join voice-over audio."])
        }
        let out = GeneratedMedia.newURL(ext: "m4a")
        if #available(macOS 15, *) {
            try await session.export(to: out, as: .m4a)
        } else {
            session.outputURL = out
            session.outputFileType = .m4a
            await session.export()
            if let error = session.error { throw error }
        }
        return out
    }
}
