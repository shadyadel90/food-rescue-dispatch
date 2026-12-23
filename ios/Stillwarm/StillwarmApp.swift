import FoodRescueCore
import FoodRescueStore
import FoodRescueUI
import SwiftUI

@main
struct StillwarmApp: App {
    @State private var model = AppModel(services: .live, lang: .saved) { UserDefaults.standard.set($0.rawValue, forKey: "lang") }
    var body: some Scene {
        WindowGroup { RootView(model: model) }
    }
}

extension Lang {
    /// What the person chose before, or the language of the iPhone.
    static var saved: Lang {
        UserDefaults.standard.string(forKey: "lang").flatMap(Lang.init) ?? (Locale.preferredLanguages.first?.hasPrefix("ar") == true ? .ar : .en)
    }
}

extension AppModel.Services {
    /// The server's address is the build setting STILLWARM_SERVER.
    static var live: Self {
        guard let text = Bundle.main.object(forInfoDictionaryKey: "StillwarmServer") as? String, let server = URL(string: text) else {
            preconditionFailure("Set STILLWARM_SERVER in the build settings of the Stillwarm target")
        }
        let session = KeychainSession()
        return Self(client: APIClient(baseURL: server, session: session), session: session, transport: HTTPTransport(baseURL: server)) { userId in
            // Without a safe place to keep it, an offer is not taken down at all. The screen then says so.
            guard let key = try? OutboxKey.load(service: "stillwarm.outbox"),
                  let folder = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
            return try? EncryptedOutboxStore(path: folder.appendingPathComponent("outbox-\(userId).db").path, key: key)
        }
    }
}
