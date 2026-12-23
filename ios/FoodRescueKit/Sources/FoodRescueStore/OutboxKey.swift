import Foundation
import Security

/// A random 32 byte key, made on first use. It stays on this device and is not part of a backup.
public enum OutboxKey {
    public struct KeychainError: Error { public let status: OSStatus }

    public static func load(service: String = "food-rescue.outbox", account: String = "database-key") throws -> Data {
        let base: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        var found: CFTypeRef?
        let read = SecItemCopyMatching(base.merging([kSecReturnData as String: true, kSecMatchLimit as String: kSecMatchLimitOne]) { $1 } as CFDictionary, &found)
        if read == errSecSuccess, let data = found as? Data { return data }
        // Any answer other than "not found" must stop here. Making a new key would lose the queue.
        guard read == errSecItemNotFound else { throw KeychainError(status: read) }

        var bytes = [UInt8](repeating: 0, count: 32)
        let random = SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes)
        guard random == errSecSuccess else { throw KeychainError(status: random) }
        let key = Data(bytes)
        let added = SecItemAdd(base.merging([kSecValueData as String: key, kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly]) { $1 } as CFDictionary, nil)
        guard added == errSecSuccess else { throw KeychainError(status: added) }
        return key
    }
}
