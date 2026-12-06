// swift-tools-version:5.10
// Command-line build of Chalchitra for Macs without Xcode (Command Line Tools only).
// Xcode users: run scripts/bootstrap.sh and use Chalchitra.xcodeproj instead.
// Build the .app with scripts/build-app.sh; run the tests with `swift test`.
import PackageDescription

let package = Package(
    name: "Chalchitra",
    platforms: [.macOS(.v14)],
    dependencies: [
        .package(url: "https://github.com/argmaxinc/WhisperKit", from: "1.1.0"),
    ],
    targets: [
        .executableTarget(
            name: "Chalchitra",
            dependencies: [.product(name: "WhisperKit", package: "WhisperKit")],
            path: "Chalchitra",
            exclude: ["Resources"]
        ),
        .testTarget(
            name: "ChalchitraTests",
            dependencies: ["Chalchitra"],
            path: "Tests/ChalchitraTests"
        ),
    ]
)
