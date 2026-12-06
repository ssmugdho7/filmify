import SwiftUI
import UniformTypeIdentifiers

@main
struct ChalchitraApp: App {
    @StateObject private var state = AppState()
    @StateObject private var l10n = L10n.shared

    init() { FontLibrary.registerBundledFonts() }

    var body: some Scene {
        WindowGroup {
            EditorView()
                .environmentObject(state)
                .environmentObject(l10n)
                .frame(minWidth: 1200, minHeight: 760)
        }
        .windowStyle(.hiddenTitleBar)
        .commands {
            CommandGroup(replacing: .newItem) {
                Button(l10n.t("menu.new")) { state.project = Project(); state.projectURL = nil }.keyboardShortcut("n")
                Button(l10n.t("menu.open")) { openProject() }.keyboardShortcut("o")
                Button(l10n.t("menu.save")) { saveProject() }.keyboardShortcut("s")
            }
            CommandGroup(replacing: .undoRedo) {
                Button(l10n.t("menu.undo")) { state.undo() }.keyboardShortcut("z")
                Button(l10n.t("menu.redo")) { state.redo() }.keyboardShortcut("z", modifiers: [.command, .shift])
            }
            CommandMenu(l10n.t("menu.clip")) {
                Button(l10n.t("menu.split")) { state.splitAtPlayhead() }.keyboardShortcut("s", modifiers: [])
                Button(l10n.t("menu.keyframe")) { state.addKeyframeAtPlayhead() }.keyboardShortcut("k", modifiers: [])
                Button(l10n.t("menu.delete")) { state.deleteSelected() }.keyboardShortcut(.delete, modifiers: [])
                Divider()
                Button(l10n.t("layer.front")) { state.moveSelectedLayer(.front) }.keyboardShortcut("]", modifiers: [.command, .shift])
                Button(l10n.t("layer.forward")) { state.moveSelectedLayer(.forward) }.keyboardShortcut("]", modifiers: [.command])
                Button(l10n.t("layer.backward")) { state.moveSelectedLayer(.backward) }.keyboardShortcut("[", modifiers: [.command])
                Button(l10n.t("layer.back")) { state.moveSelectedLayer(.back) }.keyboardShortcut("[", modifiers: [.command, .shift])
                Divider()
                Button(l10n.t("caption.edit")) { state.activeSheet = .captionEdit }
            }
        }
        Settings { SettingsView().environmentObject(l10n) }
    }

    private func openProject() {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        if panel.runModal() == .OK, let url = panel.url { state.open(url) }
    }

    private func saveProject() {
        if state.projectURL != nil { state.save(); return }
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.json]
        panel.nameFieldStringValue = "\(state.project.name).chalchitra.json"
        if panel.runModal() == .OK, let url = panel.url { state.save(to: url) }
    }
}
