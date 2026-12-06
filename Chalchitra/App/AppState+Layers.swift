import SwiftUI
import AVFoundation

enum LayerMove: String, CaseIterable { case front, forward, backward, back }

extension Project {
    /// Restacks a visual clip among the clips it overlaps in time. Only those clips get new `z` values.
    mutating func moveLayer(_ id: UUID, _ move: LayerMove) {
        var located: [(ti: Int, ci: Int)] = []
        for (ti, t) in tracks.enumerated() where t.kind == .visual {
            for ci in t.clips.indices { located.append((ti, ci)) }
        }
        guard let me = located.first(where: { tracks[$0.ti].clips[$0.ci].id == id }) else { return }
        let target = tracks[me.ti].clips[me.ci]
        var group = located.filter { l in
            let c = tracks[l.ti].clips[l.ci]
            return c.id == id || (c.start < target.end && target.start < c.end)
        }
        group.sort { a, b in
            let ca = tracks[a.ti].clips[a.ci], cb = tracks[b.ti].clips[b.ci]
            return (ca.z ?? 0, a.ti, a.ci) < (cb.z ?? 0, b.ti, b.ci)
        }
        guard let idx = group.firstIndex(where: { $0 == me }) else { return }
        let last = group.count - 1
        let dest: Int
        switch move {
        case .front: dest = last
        case .back: dest = 0
        case .forward: dest = min(idx + 1, last)
        case .backward: dest = max(idx - 1, 0)
        }
        let item = group.remove(at: idx)
        group.insert(item, at: dest)
        // Keep the group's z values centred on its old lowest value so unrelated clips keep their order.
        let base = group.map { tracks[$0.ti].clips[$0.ci].z ?? 0 }.min() ?? 0
        for (rank, l) in group.enumerated() { tracks[l.ti].clips[l.ci].z = base + rank }
    }

    /// Index of the track that holds logos, creating it above the other visual tracks if needed.
    mutating func logoTrackIndex() -> Int {
        if let i = tracks.firstIndex(where: { $0.kind == .visual && $0.name == "Logo" }) { return i }
        tracks.append(Track(kind: .visual, name: "Logo"))
        return tracks.count - 1
    }
}

extension AppState {
    func moveSelectedLayer(_ move: LayerMove) {
        guard let id = selectedClipID else { return }
        edit { $0.moveLayer(id, move) }
    }

    /// Adds the brand logo (or a picked image) for the whole video. `watermark` makes it small and faint.
    func addLogo(from url: URL? = nil, watermark: Bool = false) {
        guard let url = url ?? BrandKitStore.shared.logoURL else { errorMessage = L10n.shared.t("brand.noLogo"); return }
        let item = MediaItem(url: url, kind: .image, duration: 5)
        let id = item.id
        var clipID = UUID()
        edit { p in
            p.media.append(item)
            let ti = p.logoTrackIndex()
            let layer = watermark ? LogoLayer.watermark(id) : LogoLayer(mediaID: id)
            let clip = Clip(content: .logo(layer), start: 0, duration: max(p.duration, 3))
            clipID = clip.id
            p.tracks[ti].clips.append(clip)
        }
        selectedClipID = clipID
    }

    func addTextPreset(_ preset: TextPreset, at time: Double? = nil, position: (x: Double, y: Double)? = nil) {
        let clip = preset.clip(at: time ?? playhead, bangla: L10n.shared.language == .bn,
                               brand: BrandKitStore.shared.kit, position: position)
        addClip(clip, track: 1)
    }

    func editCaptions(_ change: (inout [CaptionCue]) -> Void) {
        edit { change(&$0.captions) }
    }

    /// Sets a custom canvas size in pixels, or nil to go back to the aspect preset.
    func setCanvas(width: Int?, height: Int?) {
        edit { p in
            if let width, let height, width >= 16, height >= 16 {
                p.customSize = CGSizeCodable(width: Double(min(width, 8192)), height: Double(min(height, 8192)))
            } else {
                p.customSize = nil
            }
        }
    }
}
