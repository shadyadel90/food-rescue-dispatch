import FoodRescueCore
import FoodRescueStore
import FoodRescueUI
import SwiftUI

@main
struct StillwarmApp: App {
    @State private var model = AppModel(services: .live, lang: .saved) { UserDefaults.standard.set($0.rawValue, forKey: "lang") }
    var body: some Scene {
        WindowGroup { RootView(model: model).preferredColorScheme(look) }
    }
    /// Light or dark follows the iPhone. A test can ask for dark, because a simulated iPhone does not always turn dark.
    private var look: ColorScheme? {
        #if DEBUG
        return UserDefaults.standard.string(forKey: "look") == "dark" ? .dark : nil
        #else
        return nil
        #endif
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
        #if DEBUG
        let here = ["localhost", "127.0.0.1"]
        #else
        let here: [String] = []
        #endif
        guard let text = Bundle.main.object(forInfoDictionaryKey: "StillwarmServer") as? String, let server = URL(string: text),
              server.scheme == "https" || here.contains(server.host ?? "") else {
            preconditionFailure("Set STILLWARM_SERVER in the build settings of the Stillwarm target to an https address")
        }
        let session = KeychainSession(isNewInstall: !UserDefaults.standard.bool(forKey: "installed"))
        UserDefaults.standard.set(true, forKey: "installed")
        return Self(client: APIClient(baseURL: server, session: session), session: session, transport: HTTPTransport(baseURL: server)) { userId in
            // Without a safe place to keep it, an offer is not taken down at all. The screen then says so.
            guard let key = try? OutboxKey.load(service: "stillwarm.outbox"),
                  var folder = try? FileManager.default.url(for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true) else { return nil }
            folder.appendPathComponent("outbox", isDirectory: true)
            var values = URLResourceValues()
            values.isExcludedFromBackup = true // its key never leaves this iPhone, so a copy on the next one could not be opened
            guard (try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)) != nil, (try? folder.setResourceValues(values)) != nil else { return nil }
            return try? EncryptedOutboxStore(path: folder.appendingPathComponent("outbox-\(userId).db").path, key: key)
        }
    }
}
