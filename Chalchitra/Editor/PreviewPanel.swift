import SwiftUI
import AVKit

struct PreviewPanel: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @State private var dragStart: Transform?

    var body: some View {
        VStack(spacing: 0) {
            GeometryReader { geo in
                let canvas = state.previewCanvasSize
                let s = min(geo.size.width / canvas.width, geo.size.height / canvas.height)
                let size = CGSize(width: canvas.width * s, height: canvas.height * s)
                ZStack {
                    Color(nsColor: .underPageBackgroundColor)
                    PlayerLayerView(player: state.player)
                        .frame(width: size.width, height: size.height)
                        .overlay { if state.showSafeZones, let p = state.previewPreset { SafeZoneOverlay(preset: p) } }
                        .gesture(moveGesture(canvasSize: size))
                        .onScrollWheel { delta in nudgeScale(delta) }
                        .dropDestination(for: String.self) { items, loc in
                            // Text presets from the gallery land where they are dropped.
                            guard let preset = items.first.flatMap(TextPreset.find) else { return false }
                            state.addTextPreset(preset, position: (Double(loc.x / size.width), Double(loc.y / size.height)))
                            return true
                        }
                }
            }
            HStack {
                Button { state.seek(0) } label: { Image(systemName: "backward.end.fill") }
                Button { state.togglePlay() } label: { Image(systemName: state.isPlaying ? "pause.fill" : "play.fill") }
                Text(timecode(state.playhead) + " / " + timecode(state.project.duration)).monospacedDigit().font(.caption)
                Spacer()
                Picker("", selection: $state.previewPreset) {
                    Text(l10n.t("common.aspect")).tag(PlatformPreset?.none)
                    ForEach(PlatformPreset.all.filter { $0.id != "master" }) { Text($0.name).tag(Optional($0)) }
                }.frame(width: 170).help(l10n.t("preview.asPlatform"))
                if state.previewPreset != nil {
                    Picker("", selection: $state.previewReframe) {
                        ForEach(ReframeMode.allCases) { Text(l10n.t($0.titleKey)).tag($0) }
                    }.frame(width: 120)
                    Toggle(l10n.t("preview.safeZones"), isOn: $state.showSafeZones).toggleStyle(.checkbox)
                }
                Button(l10n.t("preview.fit")) { setScale(1) }
                Button(l10n.t("preview.fill")) { fill() }
                Button(l10n.t("preview.center")) { state.updateSelected { $0.baseTransform.x = 0.5; $0.baseTransform.y = 0.5 } }
            }
            .buttonStyle(.borderless).padding(8)
        }
    }

    /// Dragging in the preview moves the selected clip. If the clip has keyframes, a keyframe is set at the playhead.
    private func moveGesture(canvasSize: CGSize) -> some Gesture {
        DragGesture()
            .onChanged { v in
                guard let clip = state.selectedClip else { return }
                let local = state.playhead - clip.start
                if dragStart == nil { dragStart = clip.transform(atLocal: local) }
                guard var t = dragStart else { return }
                t.x += v.translation.width / canvasSize.width
                t.y += v.translation.height / canvasSize.height
                apply(t, to: clip, local: local)
            }
            .onEnded { _ in dragStart = nil }
    }

    private func apply(_ t: Transform, to clip: Clip, local: Double) {
        state.updateSelected { c in
            if c.keyframes.isEmpty { c.baseTransform = t; return }
            c.keyframes.removeAll { abs($0.time - local) < 0.02 }
            c.keyframes.append(Keyframe(time: local, transform: t))
        }
    }

    private func nudgeScale(_ delta: CGFloat) {
        state.updateSelected { $0.baseTransform.scale = max(0.05, $0.baseTransform.scale * (1 + delta * 0.01)) }
    }
    private func setScale(_ s: Double) { state.updateSelected { $0.baseTransform.scale = s } }
    private func fill() {
        // aspect-fill: scale up by ratio of canvas aspect to source aspect (approximate via canvas ratio)
        let c = state.project.canvasSize
        setScale(max(c.width, c.height) / min(c.width, c.height))
    }

    private func timecode(_ t: Double) -> String {
        String(format: "%02d:%02d.%02d", Int(t) / 60, Int(t) % 60, Int((t - floor(t)) * 100))
    }
}

struct PlayerLayerView: NSViewRepresentable {
    let player: AVPlayer
    func makeNSView(context: Context) -> NSView {
        let v = NSView(); v.wantsLayer = true
        let layer = AVPlayerLayer(player: player)
        layer.videoGravity = .resizeAspect
        layer.autoresizingMask = [.layerWidthSizable, .layerHeightSizable]
        v.layer = layer
        return v
    }
    func updateNSView(_ nsView: NSView, context: Context) {}
}

private struct ScrollWheelModifier: ViewModifier {
    let action: (CGFloat) -> Void
    @State private var monitor: Any?
    @State private var hovering = false
    func body(content: Content) -> some View {
        content.onHover { hovering = $0 }
            .onAppear {
                monitor = NSEvent.addLocalMonitorForEvents(matching: .scrollWheel) { e in
                    if hovering { action(e.scrollingDeltaY) }
                    return e
                }
            }
            .onDisappear { if let monitor { NSEvent.removeMonitor(monitor) } }
    }
}

extension View {
    func onScrollWheel(_ action: @escaping (CGFloat) -> Void) -> some View { modifier(ScrollWheelModifier(action: action)) }
}

/// Shades the areas a platform covers with its own buttons and captions.
struct SafeZoneOverlay: View {
    let preset: PlatformPreset
    var body: some View {
        GeometryReader { g in
            VStack(spacing: 0) {
                Rectangle().fill(Color.red.opacity(0.18)).frame(height: g.size.height * preset.safeTop)
                Spacer(minLength: 0)
                Rectangle().fill(Color.red.opacity(0.18)).frame(height: g.size.height * preset.safeBottom)
            }
            .overlay(Rectangle().stroke(Color.yellow.opacity(0.6), style: StrokeStyle(lineWidth: 1, dash: [4]))
                .padding(.horizontal, g.size.width * 0.05)
                .padding(.top, g.size.height * preset.safeTop)
                .padding(.bottom, g.size.height * preset.safeBottom))
        }.allowsHitTesting(false)
    }
}
