import SwiftUI
import UniformTypeIdentifiers

/// Templates gallery + "Make an ad": product, details or script, images, voice, music → finished ad.
struct AdSheet: View {
    @EnvironmentObject var state: AppState
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss
    @ObservedObject var store = AIProviderStore.shared
    @ObservedObject var brand = BrandKitStore.shared

    @State private var templateID = "product-ad"
    @State private var brief = AdBrief()
    @State private var images: [URL] = []
    @State private var aspect: AspectPreset = .portrait9x16
    @State private var voiceMode = 1            // 0 none, 1 generated, 2 my recording
    @State private var provider: ProviderID? = AIProviderStore.shared.routing.voice
    @State private var voice: VoiceOption?
    @State private var recording: URL?
    @State private var music: URL?
    @State private var useAI = true
    @State private var note: String?

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(l10n.t("ad.title")).font(.title2.bold())
            HStack(alignment: .top, spacing: 16) {
                gallery.frame(width: 330)
                form
            }
            if let note { Text(note).font(.caption).foregroundStyle(.orange) }
            HStack {
                Button(l10n.t("ad.useSample")) { useSample() }
                Spacer()
                Button(l10n.t("common.cancel")) { dismiss() }.keyboardShortcut(.cancelAction)
                Button(l10n.t("ad.make")) { make() }.keyboardShortcut(.defaultAction).buttonStyle(.borderedProminent)
            }
        }
        .padding(20).frame(width: 940, height: 680)
        .onAppear { brief.language = l10n.language; brief.cta = brand.kit.cta.isEmpty ? "" : TemplateEngine.ctaButton(brand.kit.cta, bangla: l10n.language == .bn) }
    }

    private var gallery: some View {
        ScrollView {
            ForEach(AdTemplate.Category.allCases, id: \.self) { cat in
                Text(l10n.t("tplcat.\(cat.rawValue)")).font(.headline).frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6)
                LazyVGrid(columns: [GridItem(.flexible()), GridItem(.flexible()), GridItem(.flexible())], spacing: 8) {
                    ForEach(AdTemplate.all.filter { $0.category == cat }) { t in
                        Button { templateID = t.id } label: {
                            VStack(spacing: 3) {
                                TemplateThumb(template: t, bangla: l10n.language == .bn)
                                    .overlay(RoundedRectangle(cornerRadius: 6).stroke(templateID == t.id ? Color.accentColor : .clear, lineWidth: 3))
                                Text(l10n.t(t.titleKey)).font(.caption2).lineLimit(1)
                            }
                        }.buttonStyle(.plain)
                    }
                }
            }
        }
    }

    private var form: some View {
        Form {
            TextField(l10n.t("ad.product"), text: $brief.product)
            TextField(l10n.t("ad.details"), text: $brief.context, axis: .vertical).lineLimit(2...4)
            TextField(l10n.t("ad.script"), text: $brief.script, axis: .vertical).lineLimit(2...5)
            HStack {
                TextField(l10n.t("ad.price"), text: $brief.price)
                TextField(l10n.t("ad.oldPrice"), text: $brief.oldPrice)
            }
            TextField(l10n.t("brand.cta"), text: $brief.cta)
            HStack {
                Button(l10n.t("ad.addImages")) { images += pick([.image], many: true) }
                Text(images.isEmpty ? l10n.t("ad.noImages") : images.map(\.lastPathComponent).joined(separator: ", ")).font(.caption).lineLimit(1)
                if !images.isEmpty { Button { images = [] } label: { Image(systemName: "xmark.circle") }.buttonStyle(.borderless) }
            }
            Picker(l10n.t("common.language"), selection: $brief.language) { Text("বাংলা").tag(AppLanguage.bn); Text("English").tag(AppLanguage.en) }
                .pickerStyle(.segmented)
            HStack {
                Picker(l10n.t("common.aspect"), selection: $aspect) { ForEach(AspectPreset.allCases) { Text($0.label).tag($0) } }
                Picker(l10n.t("ad.length"), selection: $brief.seconds) { ForEach([15, 30, 45, 60], id: \.self) { Text("\($0)s").tag($0) } }
            }
            Picker(l10n.t("common.voice"), selection: $voiceMode) {
                Text(l10n.t("ai.none")).tag(0); Text(l10n.t("ad.voiceGenerated")).tag(1); Text(l10n.t("ad.voiceMine")).tag(2)
            }.pickerStyle(.segmented)
            if voiceMode == 1 { VoicePicker(provider: $provider, voice: $voice, preferBangla: brief.language == .bn) }
            if voiceMode == 2 {
                HStack { Button(l10n.t("ad.pickRecording")) { recording = pick([.audio], many: false).first }; Text(recording?.lastPathComponent ?? "—").font(.caption) }
            }
            HStack { Button(l10n.t("ad.pickMusic")) { music = pick([.audio], many: false).first }; Text(music?.lastPathComponent ?? l10n.t("ad.musicAuto")).font(.caption) }
            if store.textModel() != nil { Toggle(l10n.t("ad.useAI"), isOn: $useAI) }
            else { Text(l10n.t("ad.noAIHint")).font(.caption).foregroundStyle(.secondary) }
        }
    }

    private func pick(_ types: [UTType], many: Bool) -> [URL] {
        let p = NSOpenPanel(); p.allowedContentTypes = types; p.allowsMultipleSelection = many
        return p.runModal() == .OK ? p.urls : []
    }

    private func useSample() {
        let t = AdTemplate.find(templateID)
        let sb = t.sample(bangla: brief.language == .bn)
        brief.script = ""; brief.product = sb.scenes.first?.headline ?? ""
        brief.context = sb.scenes.dropFirst().map(\.headline).joined(separator: ", ")
    }

    private func make() {
        let tpl = AdTemplate.find(templateID)
        var b = brief; b.imageCount = images.count; b.templateID = templateID; b.tone = .promotional
        let empty = b.product.isEmpty && b.context.isEmpty && b.script.isEmpty
        var req = AdRequest(storyboard: tpl.sample(bangla: b.language == .bn), template: tpl)
        req.brand = brand.kit; req.brandLogo = brand.logoURL; req.aspect = aspect; req.images = images; req.music = music
        if voiceMode == 1, let voice { req.voice = (store.voiceProvider(provider), voice) }
        if voiceMode == 2 { req.recordedVoice = recording }
        let model = useAI ? store.textModel() : nil
        let working = l10n.t("common.working")
        dismiss()
        state.run(working) {
            if !empty {
                var sb = StoryboardWriter.ruleBased(b)
                if let model {
                    do { sb = try await StoryboardWriter.aiStoryboard(model, brief: b) }
                    catch { await MainActor.run { state.errorMessage = error.localizedDescription } }   // keeps the rule-based one
                }
                req.storyboard = sb
            }
            if req.voice == nil && req.recordedVoice == nil { req.storyboard.scenes = req.storyboard.scenes.map { var s = $0; s.voice = nil; return s } }
            let p = try await TemplateEngine.build(req)
            await MainActor.run { state.edit { $0 = p }; state.selectedClipID = nil }
            await state.analyzeVisualizerAudio()
        }
    }
}

/// Live thumbnail: the template's first scene rendered at 9:16 with its sample text.
struct TemplateThumb: View {
    let template: AdTemplate
    let bangla: Bool
    @State private var image: NSImage?

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 6).fill(Color.secondary.opacity(0.15))
            if let image { Image(nsImage: image).resizable().scaledToFit().clipShape(RoundedRectangle(cornerRadius: 6)) }
            else { ProgressView().controlSize(.small) }
        }
        .aspectRatio(9 / 16, contentMode: .fit)
        .task(id: "\(template.id)-\(bangla)") { image = await TemplateThumbnails.image(template, bangla: bangla) }
    }
}

enum TemplateThumbnails {
    @MainActor private static var cache: [String: NSImage] = [:]

    @MainActor static func image(_ t: AdTemplate, bangla: Bool) async -> NSImage? {
        let key = "\(t.id)-\(bangla)"
        if let c = cache[key] { return c }
        var req = AdRequest(storyboard: t.sample(bangla: bangla), template: t)
        req.aspect = .portrait9x16; req.useMusic = false; req.brand = BrandKitStore.shared.kit
        req.storyboard.scenes = Array(req.storyboard.scenes.prefix(1))
        guard let p = try? await TemplateEngine.build(req) else { return nil }
        let r = FrameRenderer(project: p)
        let img = r.render(time: min(p.duration * 0.75, 2.5), sources: [:])
            .transformed(by: CGAffineTransform(scaleX: 0.2, y: 0.2))
        guard let cg = CIContext().createCGImage(img, from: CGRect(x: 0, y: 0, width: 216, height: 384)) else { return nil }
        let ns = NSImage(cgImage: cg, size: NSSize(width: 216, height: 384))
        cache[key] = ns
        return ns
    }
}
