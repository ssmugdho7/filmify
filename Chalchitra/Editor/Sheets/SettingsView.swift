import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var l10n: L10n
    @Environment(\.dismiss) var dismiss
    var body: some View {
        TabView {
            GeneralSettings().tabItem { Label(l10n.t("settings.general"), systemImage: "gearshape") }
            AIProvidersSettings().tabItem { Label(l10n.t("settings.ai"), systemImage: "key.fill") }
        }
        .frame(width: 680, height: 560)
        .overlay(alignment: .bottomTrailing) {
            Button(l10n.t("common.close")) { dismiss() }.keyboardShortcut(.cancelAction).padding(12)
        }
    }
}

struct GeneralSettings: View {
    @EnvironmentObject var l10n: L10n
    var body: some View {
        Form {
            Picker(l10n.t("common.language"), selection: $l10n.languageRaw) { Text("English").tag("en"); Text("বাংলা").tag("bn") }
            Text(l10n.t("settings.privacy")).font(.caption).foregroundStyle(.secondary)
        }.padding(20)
    }
}

struct AIProvidersSettings: View {
    @EnvironmentObject var l10n: L10n
    @ObservedObject var store = AIProviderStore.shared
    @State private var selection: ProviderID = .elevenLabs

    var body: some View {
        HSplitView {
            VStack(alignment: .leading, spacing: 0) {
                List(selection: $selection) {
                    Section(l10n.t("settings.providers")) {
                        ForEach(ProviderID.allCases) { p in
                            HStack {
                                Circle().fill(store.key(p) != nil || (!p.keyRequired && store.configs[p] != nil) ? Color.green : Color.secondary.opacity(0.4))
                                    .frame(width: 8, height: 8)
                                Text(p.displayName)
                            }.tag(p)
                        }
                    }
                }
                Divider()
                RoutingView().padding(10)
            }.frame(minWidth: 240, maxWidth: 280)
            ProviderDetail(provider: selection).id(selection).frame(minWidth: 380)
        }
    }
}

/// Which provider does which job.
struct RoutingView: View {
    @EnvironmentObject var l10n: L10n
    @ObservedObject var store = AIProviderStore.shared
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(l10n.t("settings.defaults")).font(.headline)
            row(.voice, builtin: l10n.t("ai.builtinVoices"))
            row(.transcription, builtin: l10n.t("ai.onDeviceWhisper"))
            row(.text, builtin: l10n.t("ai.none"))
        }
    }
    private func row(_ c: AICapability, builtin: String) -> some View {
        Picker(l10n.t("ai.cap.\(c.rawValue)"), selection: Binding(get: { store.routing[c] }, set: { store.routing[c] = $0 })) {
            Text(builtin).tag(ProviderID?.none)
            ForEach(store.readyProviders(for: c)) { Text($0.displayName).tag(Optional($0)) }
        }.font(.caption)
    }
}

struct ProviderDetail: View {
    @EnvironmentObject var l10n: L10n
    @ObservedObject var store = AIProviderStore.shared
    let provider: ProviderID
    @State private var key = ""
    @State private var cfg: ProviderConfig
    @State private var models: [String] = []
    @State private var status: String?
    @State private var busy = false

    init(provider: ProviderID) {
        self.provider = provider
        _cfg = State(initialValue: AIProviderStore.shared.config(provider))
    }

    var body: some View {
        Form {
            Section {
                Text(provider.displayName).font(.title3.bold())
                Text(provider.capabilities.map { l10n.t("ai.cap.\($0.rawValue)") }.sorted().joined(separator: " · "))
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section(l10n.t("settings.apiKey")) {
                SecureField(provider.keyRequired ? "sk-…" : l10n.t("settings.optional"), text: $key)
                HStack {
                    Button(l10n.t("settings.save")) { save() }.keyboardShortcut(.defaultAction)
                    Button(l10n.t("settings.test")) { test() }.disabled(busy)
                    if store.key(provider) != nil { Button(l10n.t("settings.remove"), role: .destructive) { key = ""; store.setKey(provider, ""); status = nil } }
                    Spacer()
                    if let url = provider.keyHelpURL { Link(l10n.t("settings.getKey"), destination: url) }
                }
                if let status { Text(status).font(.caption).foregroundStyle(status.hasPrefix("✓") ? .green : .red) }
            }
            Section(l10n.t("settings.advanced")) {
                TextField("Base URL", text: $cfg.baseURL)
                ForEach(AICapability.allCases.filter { provider.capabilities.contains($0) }) { c in
                    HStack {
                        TextField(l10n.t("ai.cap.\(c.rawValue)") + " model", text: Binding(
                            get: { cfg.models[c] ?? "" }, set: { cfg.models[c] = $0 }))
                        if !models.isEmpty {
                            Menu("▾") { ForEach(models, id: \.self) { m in Button(m) { cfg.models[c] = m } } }.frame(width: 40)
                        }
                    }
                }
                Button(l10n.t("settings.fetchModels")) { fetchModels() }.disabled(busy)
            }
        }
        .formStyle(.grouped)
        .onAppear { key = store.key(provider) ?? "" }
        .onChange(of: cfg) { _, new in store.setConfig(provider, new) }
    }

    private func save() {
        store.setKey(provider, key)
        store.setConfig(provider, cfg)
        // Make the first configured provider the default for its jobs, if nothing is chosen yet.
        for c in provider.capabilities where store.routing[c] == nil && !key.isEmpty { store.routing[c] = provider }
        status = "✓ " + l10n.t("settings.saved")
    }

    private func fetchModels() {
        busy = true; status = nil
        Task {
            do { models = try await ModelLister.list(provider, key: key, baseURL: cfg.baseURL); status = "✓ \(models.count) models" }
            catch { status = error.localizedDescription }
            busy = false
        }
    }

    /// Cheapest possible check that the key works: list models (no generation, no cost).
    private func test() {
        busy = true; status = nil
        Task {
            do { _ = try await ModelLister.list(provider, key: key, baseURL: cfg.baseURL); status = "✓ " + l10n.t("settings.keyWorks") }
            catch { status = error.localizedDescription }
            busy = false
        }
    }
}
