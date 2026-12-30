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
        .package(url: "https://github.com/sqlcipher/SQLCipher.swift.git", exact: "4.22.0"),
    ],
    targets: [
        // Everything but the views: models, requests, words, queue and what the app does. The tests need no phone.
        .target(name: "FoodRescueCore", resources: [.process("Resources")]),
        .target(
            name: "FoodRescueStore",
            dependencies: ["FoodRescueCore", .product(name: "SQLCipher", package: "SQLCipher.swift")],
            cSettings: [.define("SQLITE_HAS_CODEC", to: nil)]
        ),
        .target(name: "FoodRescueUI", dependencies: ["FoodRescueCore"], resources: [.process("Resources")]),
        .testTarget(name: "FoodRescueCoreTests", dependencies: ["FoodRescueCore"], resources: [.copy("Fixtures")]),
    ],
    swiftLanguageModes: [.v6]
)
