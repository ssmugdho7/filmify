import SwiftUI
import UniformTypeIdentifiers

@main
struct ChalchitraApp: App {
    @StateObject private var state = AppState()
    @StateObject private var l10n = L10n.shared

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
                Button("Undo") { state.undo() }.keyboardShortcut("z")
                Button("Redo") { state.redo() }.keyboardShortcut("z", modifiers: [.command, .shift])
            }
            CommandMenu("Clip") {
                Button("Split at Playhead") { state.splitAtPlayhead() }.keyboardShortcut("s", modifiers: [])
                Button("Add Keyframe") { state.addKeyframeAtPlayhead() }.keyboardShortcut("k", modifiers: [])
                Button("Delete") { state.deleteSelected() }.keyboardShortcut(.delete, modifiers: [])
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
