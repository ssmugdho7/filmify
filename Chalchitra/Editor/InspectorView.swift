import SwiftUI

struct InspectorView: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                Text(l10n.t("panel.inspector")).font(.headline)
                if let clip = state.selectedClip { editor(for: clip) }
                else { Text(l10n.t("panel.nothing")).foregroundStyle(.secondary) }
            }.padding(12)
        }
    }

    private func bind<T>(_ get: @escaping (Clip) -> T, _ set: @escaping (inout Clip, T) -> Void) -> Binding<T> {
        Binding(get: { state.selectedClip.map(get)! }, set: { v in state.updateSelected { set(&$0, v) } })
    }

    private var isVisual: Bool {
        guard let id = state.selectedClipID else { return false }
        return state.project.tracks.contains { $0.kind == .visual && $0.clips.contains { $0.id == id } }
    }

    private func mediaKind(_ clip: Clip) -> MediaKind? {
        if case .media(let id) = clip.content { return state.project.media.first { $0.id == id }?.kind }
        return nil
    }

    @ViewBuilder private func editor(for clip: Clip) -> some View {
        if isVisual { layerSection }
        if case .text(let t) = clip.content { textSection(t) }
        if case .logo(let l) = clip.content { logoSection(l) }

        if case .logo = clip.content {} else if mediaKind(clip) != .audio {
            GroupBox(l10n.t("insp.position")) {
                VStack {
                    slider("X", bind({ $0.baseTransform.x }, { $0.baseTransform.x = $1 }), -0.5...1.5)
                    slider("Y", bind({ $0.baseTransform.y }, { $0.baseTransform.y = $1 }), -0.5...1.5)
                    slider(l10n.t("insp.scale"), bind({ $0.baseTransform.scale }, { $0.baseTransform.scale = $1 }), 0.05...4)
                    slider(l10n.t("insp.rotation"), bind({ $0.baseTransform.rotation }, { $0.baseTransform.rotation = $1 }), -.pi...(.pi))
                    slider(l10n.t("insp.opacity"), bind({ $0.baseTransform.opacity }, { $0.baseTransform.opacity = $1 }), 0...1)
                    Button(l10n.t("insp.keyframe")) { state.addKeyframeAtPlayhead() }
                }
            }
        }

        GroupBox(l10n.t("insp.speed")) {
            VStack(alignment: .leading) {
                if let kind = mediaKind(clip), kind != .image {
                    if !clip.hasSpeedRamp {
                        slider(l10n.t("insp.speed"), bind({ $0.speed }, { $0.speed = $1 }), 0.25...4)
                    }
                    SpeedRampEditor(clip: clip)
                    slider(l10n.t("insp.volume"), bind({ Double($0.volume) }, { $0.volume = Float($1) }), 0...2)
                }
                slider(l10n.t("insp.fadeIn"), bind({ $0.fadeIn }, { $0.fadeIn = $1 }), 0...5)
                slider(l10n.t("insp.fadeOut"), bind({ $0.fadeOut }, { $0.fadeOut = $1 }), 0...5)
                if isVisual {
                    Picker(l10n.t("insp.transition"), selection: bind({ $0.transitionIn }, { $0.transitionIn = $1 })) {
                        ForEach(TransitionKind.allCases, id: \.self) { Text(l10n.name("transition", $0.rawValue)).tag($0) }
                    }
                    if clip.transitionIn != .none {
                        slider(l10n.t("insp.transitionLength"), bind({ $0.transitionLength }, { $0.transitionDuration = $1 }), 0.1...2)
                    }
                }
            }
        }

        if isVisual { colorSection(clip) }

        if case .media(let id) = clip.content, state.project.media.first(where: { $0.id == id })?.cursor != nil {
            cursorSection(clip, mediaID: id)
        }
    }

    private var layerSection: some View {
        GroupBox(l10n.t("insp.layer")) {
            HStack {
                ForEach([(LayerMove.back, "square.3.layers.3d.bottom.filled"), (.backward, "square.2.layers.3d.bottom.filled"),
                         (.forward, "square.2.layers.3d.top.filled"), (.front, "square.3.layers.3d.top.filled")], id: \.0) { move, icon in
                    Button { state.moveSelectedLayer(move) } label: {
                        VStack(spacing: 2) { Image(systemName: icon); Text(l10n.t("layer.\(move.rawValue)")).font(.caption2) }
                            .frame(maxWidth: .infinity)
                    }.buttonStyle(.borderless).help(l10n.t("layer.\(move.rawValue)"))
                }
            }
        }
    }

    @ViewBuilder private func colorSection(_ clip: Clip) -> some View {
        GroupBox(l10n.t("insp.color")) {
            VStack {
                slider(l10n.t("insp.brightness"), bind({ $0.color.brightness }, { $0.color.brightness = $1 }), -0.5...0.5)
                slider(l10n.t("insp.contrast"), bind({ $0.color.contrast }, { $0.color.contrast = $1 }), 0.5...1.5)
                slider(l10n.t("insp.saturation"), bind({ $0.color.saturation }, { $0.color.saturation = $1 }), 0...2)
                Picker(l10n.t("insp.filter"), selection: bind({ $0.color.filter ?? "" }, { $0.color.filter = $1.isEmpty ? nil : $1 })) {
                    ForEach(ColorFilter.presets, id: \.nameKey) { p in Text(l10n.t(p.nameKey)).tag(p.filter ?? "") }
                }
            }
        }

        GroupBox(l10n.t("insp.greenScreen")) {
            VStack(alignment: .leading) {
                Toggle(l10n.t("insp.greenScreen"), isOn: bind({ $0.chromaKey != nil }, { $0.chromaKey = $1 ? ChromaKey() : nil }))
                if clip.chromaKey != nil {
                    ColorPicker(l10n.t("insp.keyColor"), selection: bind({ c in Color(nsColor: c.chromaKey!.keyColor.nsColor) },
                                                                        { c, v in c.chromaKey?.keyColor = RGBA(nsColor: NSColor(v)) }))
                    slider(l10n.t("insp.tolerance"), bind({ $0.chromaKey?.tolerance ?? 0.25 }, { $0.chromaKey?.tolerance = $1 }), 0.02...0.6)
                    slider(l10n.t("insp.softness"), bind({ $0.chromaKey?.softness ?? 0.1 }, { $0.chromaKey?.softness = $1 }), 0...0.4)
                }
            }
        }
    }

    private func cursorSection(_ clip: Clip, mediaID id: UUID) -> some View {
        GroupBox(l10n.t("insp.cursor")) {
            VStack(alignment: .leading) {
                let fx = clip.cursorFX ?? CursorFX()
                Picker(l10n.t("cursor.highlight"), selection: bind({ ($0.cursorFX ?? fx).highlight }, { c, v in var f = c.cursorFX ?? fx; f.highlight = v; c.cursorFX = f })) {
                    ForEach(CursorFX.Highlight.allCases, id: \.self) { Text(l10n.name("cursor", $0.rawValue)).tag($0) }
                }
                Picker(l10n.t("cursor.click"), selection: bind({ ($0.cursorFX ?? fx).click }, { c, v in var f = c.cursorFX ?? fx; f.click = v; c.cursorFX = f })) {
                    ForEach(CursorFX.ClickStyle.allCases, id: \.self) { Text(l10n.name("cursor", $0.rawValue)).tag($0) }
                }
                Toggle(l10n.t("cursor.autoZoom"), isOn: bind({ ($0.cursorFX ?? fx).autoZoom }, { c, v in var f = c.cursorFX ?? fx; f.autoZoom = v; c.cursorFX = f }))
                ClickListEditor(mediaID: id)
            }
        }
    }

    @ViewBuilder private func textSection(_ t: TextLayer) -> some View {
        GroupBox(l10n.t("insp.text")) {
            VStack(alignment: .leading) {
                TextField("", text: textBind(t, \.text), axis: .vertical).lineLimit(2...5)
                slider(l10n.t("insp.size"), textBind(t, \.fontSize), 16...300)
                ColorPicker(l10n.t("insp.textColor"), selection: Binding(get: { Color(nsColor: t.color.nsColor) },
                                                                        set: { v in updateText { $0.color = RGBA(nsColor: NSColor(v)) } }))
                Toggle(l10n.t("insp.box"), isOn: Binding(get: { t.background != nil },
                                                         set: { on in updateText { $0.background = on ? BrandKitStore.shared.kit.color(.primary) : nil } }))
                if let box = t.background {
                    ColorPicker(l10n.t("insp.boxColor"), selection: Binding(get: { Color(nsColor: box.nsColor) },
                                                                           set: { v in updateText { $0.background = RGBA(nsColor: NSColor(v)) } }))
                }
                slider(l10n.t("insp.outline"), textBind(t, \.strokeWidth), 0...20)
                Picker(l10n.t("insp.font"), selection: textBind(t, \.fontName)) {
                    ForEach(FontLibrary.choices(including: t.fontName), id: \.self) { Text(FontLibrary.displayName($0)).tag($0) }
                }
                Picker(l10n.t("insp.animation"), selection: textBind(t, \.animation)) {
                    ForEach(TextAnimation.allCases) { Text(l10n.name("anim", $0.rawValue)).tag($0) }
                }
            }
        }
    }

    @ViewBuilder private func logoSection(_ l: LogoLayer) -> some View {
        GroupBox(l10n.t("tool.logo")) {
            VStack(alignment: .leading) {
                Picker(l10n.t("logo.corner"), selection: logoBind(l, \.corner)) {
                    ForEach(LogoLayer.Corner.allCases, id: \.self) { Text(l10n.name("corner", $0.rawValue)).tag($0) }
                }
                slider(l10n.t("insp.size"), logoBind(l, \.size), 0.04...0.6)
                slider(l10n.t("logo.margin"), logoBind(l, \.margin), 0...0.2)
                slider(l10n.t("insp.opacity"), logoBind(l, \.opacity), 0.05...1)
                Picker(l10n.t("logo.intro"), selection: logoBind(l, \.intro)) {
                    ForEach(LogoLayer.Motion.allCases, id: \.self) { Text(l10n.name("motion", $0.rawValue)).tag($0) }
                }
                Picker(l10n.t("logo.outro"), selection: logoBind(l, \.outro)) {
                    ForEach(LogoLayer.Motion.allCases, id: \.self) { Text(l10n.name("motion", $0.rawValue)).tag($0) }
                }
            }
        }
    }

    private func updateText(_ change: @escaping (inout TextLayer) -> Void) {
        state.updateSelected { c in if case .text(var tl) = c.content { change(&tl); c.content = .text(tl) } }
    }
    private func textBind<T>(_ t: TextLayer, _ kp: WritableKeyPath<TextLayer, T>) -> Binding<T> {
        Binding(get: {
            if case .text(let cur) = state.selectedClip?.content { return cur[keyPath: kp] }
            return t[keyPath: kp]
        }, set: { v in updateText { $0[keyPath: kp] = v } })
    }
    private func logoBind<T>(_ l: LogoLayer, _ kp: WritableKeyPath<LogoLayer, T>) -> Binding<T> {
        Binding(get: {
            if case .logo(let cur) = state.selectedClip?.content { return cur[keyPath: kp] }
            return l[keyPath: kp]
        }, set: { v in state.updateSelected { c in if case .logo(var cur) = c.content { cur[keyPath: kp] = v; c.content = .logo(cur) } } })
    }

    private func slider(_ label: String, _ value: Binding<Double>, _ range: ClosedRange<Double>) -> some View {
        HStack {
            Text(label).font(.caption).frame(width: 70, alignment: .leading)
            Slider(value: value, in: range)
            Text(String(format: "%.2f", value.wrappedValue)).font(.caption.monospacedDigit()).frame(width: 40)
        }
    }
}

/// Speed curve: pick a preset or drag the points up (faster) and down (slower).
struct SpeedRampEditor: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    let clip: Clip
    @State private var draft: [Double]?

    private var values: [Double] { draft ?? clip.speedRamp ?? [] }
    private static let lo = log(SpeedRamp.minSpeed), hi = log(SpeedRamp.maxSpeed)
    private func y(_ v: Double, _ h: CGFloat) -> CGFloat { h * (1 - CGFloat((log(v) - Self.lo) / (Self.hi - Self.lo))) }
    private func v(_ y: CGFloat, _ h: CGFloat) -> Double { exp(Self.lo + Double(1 - min(max(y / h, 0), 1)) * (Self.hi - Self.lo)) }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Menu {
                Button(l10n.t("ramp.none")) { state.updateSelected { $0.setSpeedRamp(nil) } }
                Button(l10n.t("ramp.custom")) { state.updateSelected { $0.setSpeedRamp([1, 1, 1, 1, 1]) } }
                Divider()
                ForEach(SpeedRamp.presets, id: \.key) { p in
                    Button(l10n.t(p.key)) { state.updateSelected { $0.setSpeedRamp(p.values) } }
                }
            } label: { Label(l10n.t("insp.speedRamp"), systemImage: "speedometer") }
            if values.count >= 2 {
                GeometryReader { g in
                    let w = g.size.width, h = g.size.height
                    let pts = values.enumerated().map { i, s in CGPoint(x: w * CGFloat(i) / CGFloat(values.count - 1), y: y(s, h)) }
                    ZStack(alignment: .topLeading) {
                        RoundedRectangle(cornerRadius: 6).fill(Color.secondary.opacity(0.1))
                        Path { p in p.move(to: CGPoint(x: 0, y: y(1, h))); p.addLine(to: CGPoint(x: w, y: y(1, h))) }
                            .stroke(Color.secondary.opacity(0.5), style: StrokeStyle(lineWidth: 1, dash: [3]))
                        Path { p in p.addLines(pts) }.stroke(Color.accentColor, lineWidth: 2)
                        ForEach(pts.indices, id: \.self) { i in
                            Circle().fill(Color.accentColor).frame(width: 12, height: 12)
                                .position(pts[i])
                                .gesture(DragGesture().onChanged { d in
                                    var vals = values; vals[i] = v(d.location.y, h); draft = vals
                                }.onEnded { _ in
                                    if let d = draft { state.updateSelected { $0.setSpeedRamp(d) } }
                                    draft = nil
                                })
                                .help(String(format: "%.2f×", values[i]))
                        }
                    }
                }.frame(height: 80)
                Text(l10n.t("ramp.hint")).font(.caption2).foregroundStyle(.secondary)
            }
        }
    }
}

/// Toggle auto-zoom per recorded click.
struct ClickListEditor: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    let mediaID: UUID
    var body: some View {
        if let mi = state.project.media.firstIndex(where: { $0.id == mediaID }), let clicks = state.project.media[mi].cursor?.clicks {
            ForEach(clicks.indices, id: \.self) { i in
                Toggle(l10n.f("cursor.clickAt", clicks[i].t), isOn: Binding(
                    get: { state.project.media[mi].cursor?.clicks[i].zoomEnabled ?? true },
                    set: { v in state.edit { $0.media[mi].cursor?.clicks[i].zoomEnabled = v } }))
                .font(.caption)
            }
        }
    }
}

extension RGBA {
    init(nsColor: NSColor) {
        let c = nsColor.usingColorSpace(.sRGB) ?? .white
        self.init(r: c.redComponent, g: c.greenComponent, b: c.blueComponent, a: c.alphaComponent)
    }
}
