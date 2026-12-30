import Foundation
import FoodRescueCore
import Security

/// The session token, in the Keychain of this device only.
public actor KeychainSession: SessionStore {
    private let query: [String: any Sendable]
    public init(service: String = "stillwarm.session", account: String = "token", isNewInstall: Bool = false) {
        query = [kSecClass as String: kSecClassGenericPassword as String, kSecAttrService as String: service, kSecAttrAccount as String: account]
        if isNewInstall { SecItemDelete(query as CFDictionary) } // the Keychain outlives an app that was deleted
    }
    public func token() -> String? {
        var found: CFTypeRef?
        let ask = query.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne as String]) { $1 }
        guard SecItemCopyMatching(ask as CFDictionary, &found) == errSecSuccess, let data = found as? Data else { return nil }
        return String(data: data, encoding: .utf8)
    }
    public func save(_ token: String?) {
        SecItemDelete(query as CFDictionary)
        guard let token else { return }
        let item = query.merging([kSecValueData as String: Data(token.utf8), kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly as String]) { $1 }
        SecItemAdd(item as CFDictionary, nil)
    }
}
