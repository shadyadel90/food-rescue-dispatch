import Foundation
import FoodRescueCore
import SQLCipher

public enum StoreError: Error, Equatable {
    case open(Int32)
    case notEncrypted
    case query(Int32)
}

/// The outbox in a SQLCipher database. The key comes from the Keychain, see `OutboxKey`.
public actor EncryptedOutboxStore: OutboxStore {
    // The connection is used only on this actor. `nonisolated(unsafe)` is for `deinit`, which runs when nobody else holds the actor.
    private nonisolated(unsafe) var db: OpaquePointer?
    private static let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

    public init(path: String, key: Data) throws {
        var handle: OpaquePointer?
        let opened = sqlite3_open_v2(path, &handle, SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE | SQLITE_OPEN_FULLMUTEX, nil)
        guard opened == SQLITE_OK, let handle else {
            sqlite3_close_v2(handle)
            throw StoreError.open(opened)
        }
        do {
            let keyed = key.withUnsafeBytes { sqlite3_key(handle, $0.baseAddress, Int32($0.count)) }
            guard keyed == SQLITE_OK else { throw StoreError.open(keyed) }
            // Plain SQLite ignores the key without an error. This stops the app from writing readable data by mistake.
            guard try Self.text(handle, "PRAGMA cipher_version") != nil else { throw StoreError.notEncrypted }
            try Self.run(handle, "PRAGMA journal_mode = WAL")
            try Self.run(handle, """
            CREATE TABLE IF NOT EXISTS outbox (
              id TEXT PRIMARY KEY, kind TEXT NOT NULL, path TEXT NOT NULL, body BLOB NOT NULL,
              created_at REAL NOT NULL, attempts INTEGER NOT NULL, not_before REAL NOT NULL, state TEXT NOT NULL
            )
            """)
        } catch {
            sqlite3_close_v2(handle)
            throw error
        }
        db = handle
    }

    deinit { sqlite3_close_v2(db) }

    public func save(_ item: OutboxItem) throws {
        let sql = """
        INSERT INTO outbox (id, kind, path, body, created_at, attempts, not_before, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET attempts = excluded.attempts, not_before = excluded.not_before, state = excluded.state
        """
        try prepared(sql) { s in
            bind(s, 1, item.id.uuidString)
            bind(s, 2, item.kind.rawValue)
            bind(s, 3, item.path)
            _ = item.body.withUnsafeBytes { sqlite3_bind_blob(s, 4, $0.baseAddress, Int32($0.count), Self.transient) }
            sqlite3_bind_double(s, 5, item.createdAt.timeIntervalSince1970)
            sqlite3_bind_int64(s, 6, Int64(item.attempts))
            sqlite3_bind_double(s, 7, item.notBefore.timeIntervalSince1970)
            bind(s, 8, item.state.rawValue)
            let code = sqlite3_step(s)
            guard code == SQLITE_DONE else { throw StoreError.query(code) }
        }
    }

    public func all() throws -> [OutboxItem] {
        try prepared("SELECT id, kind, path, body, created_at, attempts, not_before, state FROM outbox ORDER BY created_at, id") { s in
            var items: [OutboxItem] = []
            while true {
                let code = sqlite3_step(s)
                if code == SQLITE_DONE { return items }
                guard code == SQLITE_ROW else { throw StoreError.query(code) }
                guard let id = UUID(uuidString: column(s, 0)), let kind = OutboxItem.Kind(rawValue: column(s, 1)), let state = OutboxItem.State(rawValue: column(s, 7)) else { continue }
                let size = Int(sqlite3_column_bytes(s, 3))
                let body = sqlite3_column_blob(s, 3).map { Data(bytes: $0, count: size) } ?? Data()
                items.append(OutboxItem(
                    id: id, kind: kind, path: column(s, 2), body: body,
                    createdAt: Date(timeIntervalSince1970: sqlite3_column_double(s, 4)),
                    attempts: Int(sqlite3_column_int64(s, 5)),
                    notBefore: Date(timeIntervalSince1970: sqlite3_column_double(s, 6)),
                    state: state
                ))
            }
        }
    }

    public func remove(_ id: UUID) throws {
        try prepared("DELETE FROM outbox WHERE id = ?") { s in
            bind(s, 1, id.uuidString)
            let code = sqlite3_step(s)
            guard code == SQLITE_DONE else { throw StoreError.query(code) }
        }
    }

    private func prepared<T>(_ sql: String, _ body: (OpaquePointer?) throws -> T) throws -> T {
        var statement: OpaquePointer?
        let code = sqlite3_prepare_v2(db, sql, -1, &statement, nil)
        guard code == SQLITE_OK else { throw StoreError.query(code) }
        defer { sqlite3_finalize(statement) }
        return try body(statement)
    }

    private func bind(_ s: OpaquePointer?, _ index: Int32, _ value: String) {
        sqlite3_bind_text(s, index, value, -1, Self.transient)
    }

    private func column(_ s: OpaquePointer?, _ index: Int32) -> String {
        sqlite3_column_text(s, index).map { String(cString: $0) } ?? ""
    }

    private static func run(_ db: OpaquePointer, _ sql: String) throws {
        let code = sqlite3_exec(db, sql, nil, nil, nil)
        guard code == SQLITE_OK else { throw StoreError.query(code) }
    }

    private static func text(_ db: OpaquePointer, _ sql: String) throws -> String? {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK else { return nil }
        defer { sqlite3_finalize(statement) }
        guard sqlite3_step(statement) == SQLITE_ROW, let raw = sqlite3_column_text(statement, 0) else { return nil }
        return String(cString: raw)
    }
}
