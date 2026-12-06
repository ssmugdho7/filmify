import Foundation

/// Voice-overs and other generated files live here so projects can be reopened later.
enum GeneratedMedia {
    static var folder: URL {
        let movies = FileManager.default.urls(for: .moviesDirectory, in: .userDomainMask)[0]
        let dir = movies.appendingPathComponent("Chalchitra Studio/Generated", isDirectory: true)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        return dir
    }
    static func newURL(ext: String) -> URL { folder.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext) }
}
