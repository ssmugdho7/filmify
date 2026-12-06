import SwiftUI

struct TimelineView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var pxPerSec: CGFloat = 60
    private let headerW: CGFloat = 110
    private let rowH: CGFloat = 44

    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Button { state.splitAtPlayhead() } label: { Image(systemName: "scissors") }.help(l10n.t("menu.split") + " (S)")
                Button { state.addKeyframeAtPlayhead() } label: { Image(systemName: "diamond") }.help(l10n.t("menu.keyframe") + " (K)")
                Button { state.deleteSelected() } label: { Image(systemName: "trash") }.help(l10n.t("menu.delete"))
                Divider().frame(height: 16)
                Button { state.moveSelectedLayer(.backward) } label: { Image(systemName: "square.2.layers.3d.bottom.filled") }
                    .help(l10n.t("layer.backward"))
                Button { state.moveSelectedLayer(.forward) } label: { Image(systemName: "square.2.layers.3d.top.filled") }
                    .help(l10n.t("layer.forward"))
                Button { state.activeSheet = .captionEdit } label: { Image(systemName: "captions.bubble") }
                    .help(l10n.t("caption.edit"))
                Spacer()
                Image(systemName: "minus.magnifyingglass")
                Slider(value: $pxPerSec, in: 10...300).frame(width: 140)
                Image(systemName: "plus.magnifyingglass")
            }.buttonStyle(.borderless).padding(.horizontal, 8).padding(.vertical, 4)

            ScrollView([.horizontal, .vertical]) {
                let width = max(CGFloat(state.project.duration + 10) * pxPerSec, 800)
                ZStack(alignment: .topLeading) {
                    VStack(alignment: .leading, spacing: 2) {
                        Ruler(pxPerSec: pxPerSec, duration: state.project.duration + 10)
                            .frame(width: width, height: 22).padding(.leading, headerW)
                            .contentShape(Rectangle())
                            .gesture(DragGesture(minimumDistance: 0).onChanged { state.seek(Double(($0.location.x - headerW) / pxPerSec)) })
                        ForEach(state.project.tracks.indices, id: \.self) { ti in trackRow(ti, width: width) }
                    }
                    Rectangle().fill(Color.red).frame(width: 2)
                        .offset(x: headerW + CGFloat(state.playhead) * pxPerSec)
                        .allowsHitTesting(false)
                }
            }
        }
        .background(Color(nsColor: .controlBackgroundColor))
    }

    @ViewBuilder private func trackRow(_ ti: Int, width: CGFloat) -> some View {
        let track = state.project.tracks[ti]
        HStack(spacing: 0) {
            HStack {
                Text(l10n.trackName(track.name)).font(.caption).lineLimit(1)
                Spacer()
                Button { state.edit { $0.tracks[ti].isHidden.toggle() } } label: { Image(systemName: track.isHidden ? "eye.slash" : "eye") }
                Button { state.edit { $0.tracks[ti].isMuted.toggle() } } label: { Image(systemName: track.isMuted ? "speaker.slash" : "speaker.wave.1") }
            }.buttonStyle(.borderless).padding(.horizontal, 6).frame(width: headerW, height: rowH)
                .background(Color.secondary.opacity(0.1))
            ZStack(alignment: .leading) {
                Rectangle().fill(Color.secondary.opacity(0.06)).frame(width: width, height: rowH)
                if track.kind == .caption {
                    ForEach(state.project.captions) { cue in
                        RoundedRectangle(cornerRadius: 4).fill(Color.purple.opacity(0.6))
                            .overlay(Text(cue.text).font(.caption2).lineLimit(1).padding(.horizontal, 4), alignment: .leading)
                            .frame(width: max(CGFloat(cue.end - cue.start) * pxPerSec, 4), height: rowH - 8)
                            .offset(x: CGFloat(cue.start) * pxPerSec)
                            .onTapGesture(count: 2) { state.seek(cue.start); state.activeSheet = .captionEdit }
                            .onTapGesture { state.seek(cue.start) }
                            .help(l10n.t("caption.editHint"))
                    }
                } else {
                    ForEach(track.clips) { clip in
                        ClipView(clip: clip, trackIndex: ti, pxPerSec: pxPerSec, height: rowH - 6)
                    }
                }
            }
            .dropDestination(for: String.self) { ids, loc in
                let time = max(Double(loc.x / pxPerSec), 0)
                if let preset = ids.first.flatMap(TextPreset.find) { state.addTextPreset(preset, at: time); return true }
                guard let id = ids.first.flatMap(UUID.init(uuidString:)),
                      let item = state.project.media.first(where: { $0.id == id }) else { return false }
                state.addToTimeline(item, at: max(Double(loc.x / pxPerSec), 0)); return true
            }
        }
    }
}

struct ClipView: View {
    @EnvironmentObject var state: AppState
    let clip: Clip
    let trackIndex: Int
    let pxPerSec: CGFloat
    let height: CGFloat
    @State private var dragOffset: CGFloat = 0
    @State private var trimDelta: CGFloat = 0

    var body: some View {
        let selected = state.selectedClipID == clip.id
        let w = max(CGFloat(clip.duration) * pxPerSec + trimDelta, 6)
        RoundedRectangle(cornerRadius: 5)
            .fill(color.opacity(selected ? 0.95 : 0.7))
            .overlay(RoundedRectangle(cornerRadius: 5).stroke(selected ? Color.white : .clear, lineWidth: 2))
            .overlay(alignment: .leading) { Text(title).font(.caption2).lineLimit(1).padding(.horizontal, 6).foregroundStyle(.white) }
            .overlay(alignment: .bottomLeading) {
                ForEach(clip.keyframes) { k in
                    Image(systemName: "diamond.fill").font(.system(size: 7)).foregroundStyle(.yellow)
                        .offset(x: CGFloat(k.time) * pxPerSec - 3, y: -2)
                }
            }
            .overlay(alignment: .trailing) {
                Rectangle().fill(Color.white.opacity(0.001)).frame(width: 8)
                    .onHover { $0 ? NSCursor.resizeLeftRight.push() : NSCursor.pop() }
                    .gesture(DragGesture().onChanged { trimDelta = $0.translation.width }.onEnded { _ in
                        let d = Double(trimDelta / pxPerSec); trimDelta = 0
                        state.selectedClipID = clip.id
                        state.updateSelected { $0.duration = max(0.1, $0.duration + d) }
                    })
            }
            .frame(width: w, height: height)
            .offset(x: CGFloat(clip.start) * pxPerSec + dragOffset)
            .onTapGesture { state.selectedClipID = clip.id }
            .gesture(DragGesture(minimumDistance: 3).onChanged { dragOffset = $0.translation.width }.onEnded { _ in
                let d = Double(dragOffset / pxPerSec); dragOffset = 0
                state.selectedClipID = clip.id
                state.updateSelected { $0.start = max(0, $0.start + d) }
            })
    }

    private var color: Color {
        switch clip.content {
        case .media(let id):
            switch state.project.media.first(where: { $0.id == id })?.kind {
            case .audio: return .green
            case .image: return .orange
            default: return .blue
            }
        case .text: return .pink
        case .shape: return .teal
        case .solid: return .gray
        case .carousel: return .indigo
        case .visualizer: return .mint
        case .logo: return .yellow
        case .gradient: return .purple
        }
    }

    private var title: String {
        switch clip.content {
        case .media(let id): return state.project.media.first { $0.id == id }?.name ?? "Media"
        case .text(let t): return t.text
        case .shape(let s): return L10n.shared.name("shape", s.kind.rawValue)
        case .solid: return L10n.shared.t("clip.color")
        case .carousel: return L10n.shared.t("tool.carousel")
        case .visualizer: return L10n.shared.t("clip.visualizer")
        case .logo: return L10n.shared.t("tool.logo")
        case .gradient: return L10n.shared.t("clip.gradient")
        }
    }
}

struct Ruler: View {
    let pxPerSec: CGFloat
    let duration: Double
    var body: some View {
        Canvas { ctx, size in
            let step: Double = pxPerSec > 100 ? 1 : pxPerSec > 30 ? 5 : 10
            var t = 0.0
            while t <= duration {
                let x = CGFloat(t) * pxPerSec
                ctx.stroke(Path { $0.move(to: CGPoint(x: x, y: size.height - 8)); $0.addLine(to: CGPoint(x: x, y: size.height)) },
                           with: .color(.secondary))
                ctx.draw(Text(String(format: "%d:%02d", Int(t) / 60, Int(t) % 60)).font(.system(size: 9)),
                         at: CGPoint(x: x + 14, y: 7))
                t += step
            }
        }
    }
}
