// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "FoodRescueKit",
    defaultLocalization: "en",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "FoodRescueCore", targets: ["FoodRescueCore"]),
        .library(name: "FoodRescueStore", targets: ["FoodRescueStore"]),
        .library(name: "FoodRescueUI", targets: ["FoodRescueUI"]),
    ],
    dependencies: [
        .package(url: "https://github.com/sqlcipher/SQLCipher.swift.git", from: "4.21.0"),
    ],
    targets: [
        // Queue, tokens and sync. Foundation only, so the tests need no phone.
        .target(name: "FoodRescueCore"),
        .target(
            name: "FoodRescueStore",
            dependencies: ["FoodRescueCore", .product(name: "SQLCipher", package: "SQLCipher.swift")],
            cSettings: [.define("SQLITE_HAS_CODEC", to: nil)]
        ),
        .target(name: "FoodRescueUI", dependencies: ["FoodRescueCore"]),
        .testTarget(name: "FoodRescueCoreTests", dependencies: ["FoodRescueCore"]),
    ],
    swiftLanguageModes: [.v6]
)
