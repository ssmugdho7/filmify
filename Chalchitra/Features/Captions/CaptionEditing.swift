import Foundation

/// Edits to caption cues after transcription. Pure functions on the cue list, so they are easy to test
/// and every edit goes through the project's undo.
enum CaptionEditing {
    static let minCue = 0.2

    /// Replaces a cue's text. Word timings are spread over the cue's span in proportion to word length.
    static func setText(_ cues: inout [CaptionCue], id: UUID, text: String) {
        guard let i = cues.firstIndex(where: { $0.id == id }) else { return }
        let words = text.split(whereSeparator: \.isWhitespace).map(String.init)
        guard !words.isEmpty else { cues.remove(at: i); return }
        cues[i].words = spread(words, from: cues[i].start, to: max(cues[i].end, cues[i].start + minCue))
    }

    static func spread(_ words: [String], from start: Double, to end: Double) -> [CaptionWord] {
        let weights = words.map { Double(max($0.count, 1)) }, total = weights.reduce(0, +)
        var t = start, out: [CaptionWord] = []
        for (w, k) in zip(words, weights) {
            let len = (end - start) * k / total
            out.append(CaptionWord(text: w, start: t, end: t + len)); t += len
        }
        return out
    }

    /// Moves a whole cue earlier or later.
    static func shift(_ cues: inout [CaptionCue], id: UUID, by delta: Double) {
        guard let i = cues.firstIndex(where: { $0.id == id }) else { return }
        let d = max(delta, -cues[i].start)
        for w in cues[i].words.indices { cues[i].words[w].start += d; cues[i].words[w].end += d }
        sort(&cues)
    }

    /// Moves a cue's start and/or end; the words are rescaled to fit.
    static func trim(_ cues: inout [CaptionCue], id: UUID, start ds: Double = 0, end de: Double = 0) {
        guard let i = cues.firstIndex(where: { $0.id == id }) else { return }
        let s0 = cues[i].start, e0 = cues[i].end
        let s1 = max(0, s0 + ds), e1 = max(s1 + minCue, e0 + de)
        let k = (e1 - s1) / max(e0 - s0, 0.001)
        for w in cues[i].words.indices {
            cues[i].words[w].start = s1 + (cues[i].words[w].start - s0) * k
            cues[i].words[w].end = s1 + (cues[i].words[w].end - s0) * k
        }
        sort(&cues)
    }

    /// Joins a cue with the one after it.
    static func mergeWithNext(_ cues: inout [CaptionCue], id: UUID) {
        sort(&cues)
        guard let i = cues.firstIndex(where: { $0.id == id }), i + 1 < cues.count else { return }
        cues[i].words += cues[i + 1].words
        cues.remove(at: i + 1)
    }

    /// Splits a cue before word `index` (default: the middle).
    static func split(_ cues: inout [CaptionCue], id: UUID, beforeWord index: Int? = nil) {
        guard let i = cues.firstIndex(where: { $0.id == id }) else { return }
        let words = cues[i].words
        guard words.count >= 2 else { return }
        let k = min(max(index ?? words.count / 2, 1), words.count - 1)
        cues[i].words = Array(words[..<k])
        cues.insert(CaptionCue(words: Array(words[k...])), at: i + 1)
    }

    static func delete(_ cues: inout [CaptionCue], id: UUID) { cues.removeAll { $0.id == id } }

    /// Adds a new cue at `time`, in the first gap at or after it.
    @discardableResult
    static func add(_ cues: inout [CaptionCue], at time: Double, text: String, length: Double = 2) -> UUID {
        sort(&cues)
        var start = max(time, 0)
        for c in cues where c.end > start && c.start < start + length { start = max(start, c.end) }
        let cue = CaptionCue(words: spread(text.split(separator: " ").map(String.init), from: start, to: start + length))
        cues.append(cue); sort(&cues)
        return cue.id
    }

    static func sort(_ cues: inout [CaptionCue]) { cues.sort { $0.start < $1.start } }
}
