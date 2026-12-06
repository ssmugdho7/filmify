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

    @ViewBuilder private func editor(for clip: Clip) -> some View {
        if case .text(let t) = clip.content { textSection(t) }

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

        GroupBox(l10n.t("insp.speed")) {
            VStack {
                slider(l10n.t("insp.speed"), bind({ $0.speed }, { $0.speed = $1 }), 0.25...4)
                slider(l10n.t("insp.volume"), bind({ Double($0.volume) }, { $0.volume = Float($1) }), 0...2)
                slider(l10n.t("insp.fadeIn"), bind({ $0.fadeIn }, { $0.fadeIn = $1 }), 0...5)
                slider(l10n.t("insp.fadeOut"), bind({ $0.fadeOut }, { $0.fadeOut = $1 }), 0...5)
                Picker(l10n.t("insp.transition"), selection: bind({ $0.transitionIn }, { $0.transitionIn = $1 })) {
                    ForEach(TransitionKind.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                }
            }
        }

        GroupBox(l10n.t("insp.color")) {
            VStack {
                slider(l10n.t("insp.brightness"), bind({ $0.color.brightness }, { $0.color.brightness = $1 }), -0.5...0.5)
                slider(l10n.t("insp.contrast"), bind({ $0.color.contrast }, { $0.color.contrast = $1 }), 0.5...1.5)
                slider(l10n.t("insp.saturation"), bind({ $0.color.saturation }, { $0.color.saturation = $1 }), 0...2)
                Picker("Filter", selection: bind({ $0.color.filter ?? "" }, { $0.color.filter = $1.isEmpty ? nil : $1 })) {
                    ForEach(ColorFilter.presets, id: \.nameKey) { p in Text(p.nameKey.replacingOccurrences(of: "color.", with: "").capitalized).tag(p.filter ?? "") }
                }
            }
        }

        GroupBox(l10n.t("insp.greenScreen")) {
            VStack(alignment: .leading) {
                Toggle(l10n.t("insp.greenScreen"), isOn: bind({ $0.chromaKey != nil }, { $0.chromaKey = $1 ? ChromaKey() : nil }))
                if clip.chromaKey != nil {
                    ColorPicker("Key color", selection: bind({ c in Color(nsColor: c.chromaKey!.keyColor.nsColor) },
                                                            { c, v in c.chromaKey?.keyColor = RGBA(nsColor: NSColor(v)) }))
                    slider("Tolerance", bind({ $0.chromaKey?.tolerance ?? 0.25 }, { $0.chromaKey?.tolerance = $1 }), 0.02...0.6)
                    slider("Softness", bind({ $0.chromaKey?.softness ?? 0.1 }, { $0.chromaKey?.softness = $1 }), 0...0.4)
                }
            }
        }

        if case .media(let id) = clip.content, state.project.media.first(where: { $0.id == id })?.cursor != nil {
            GroupBox(l10n.t("insp.cursor")) {
                VStack(alignment: .leading) {
                    let fx = clip.cursorFX ?? CursorFX()
                    Picker("Highlight", selection: bind({ ($0.cursorFX ?? fx).highlight }, { c, v in var f = c.cursorFX ?? fx; f.highlight = v; c.cursorFX = f })) {
                        ForEach(CursorFX.Highlight.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    Picker("Click", selection: bind({ ($0.cursorFX ?? fx).click }, { c, v in var f = c.cursorFX ?? fx; f.click = v; c.cursorFX = f })) {
                        ForEach(CursorFX.ClickStyle.allCases, id: \.self) { Text($0.rawValue).tag($0) }
                    }
                    Toggle("Auto zoom", isOn: bind({ ($0.cursorFX ?? fx).autoZoom }, { c, v in var f = c.cursorFX ?? fx; f.autoZoom = v; c.cursorFX = f }))
                    ClickListEditor(mediaID: id)
                }
            }
        }
    }

    @ViewBuilder private func textSection(_ t: TextLayer) -> some View {
        GroupBox(l10n.t("insp.text")) {
            VStack(alignment: .leading) {
                TextField("", text: textBind(t, \.text), axis: .vertical).lineLimit(2...5)
                slider("Size", textBind(t, \.fontSize), 16...300)
                ColorPicker("Color", selection: Binding(get: { Color(nsColor: t.color.nsColor) },
                                                        set: { v in updateText { $0.color = RGBA(nsColor: NSColor(v)) } }))
                Picker(l10n.t("insp.animation"), selection: textBind(t, \.animation)) {
                    ForEach(TextAnimation.allCases) { Text($0.rawValue).tag($0) }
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

    private func slider(_ label: String, _ value: Binding<Double>, _ range: ClosedRange<Double>) -> some View {
        HStack {
            Text(label).font(.caption).frame(width: 70, alignment: .leading)
            Slider(value: value, in: range)
            Text(String(format: "%.2f", value.wrappedValue)).font(.caption.monospacedDigit()).frame(width: 40)
        }
    }
}

/// Toggle auto-zoom per recorded click.
struct ClickListEditor: View {
    @EnvironmentObject var state: AppState
    let mediaID: UUID
    var body: some View {
        if let mi = state.project.media.firstIndex(where: { $0.id == mediaID }), let clicks = state.project.media[mi].cursor?.clicks {
            ForEach(clicks.indices, id: \.self) { i in
                Toggle(String(format: "Click @ %.1fs", clicks[i].t), isOn: Binding(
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
