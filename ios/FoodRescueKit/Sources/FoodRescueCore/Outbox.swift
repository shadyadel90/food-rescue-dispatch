import Foundation

/// One thing the phone still has to tell the server. The key is made once, on the phone, and never changes.
/// The server uses it to store a repeated send only once.
public struct OutboxItem: Codable, Sendable, Equatable, Identifiable {
    public enum Kind: String, Codable, Sendable { case offer, command }
    public enum State: String, Codable, Sendable { case waiting, needsAttention }

    public let id: UUID
    public let kind: Kind
    public let path: String
    public let body: Data
    public let createdAt: Date
    public var attempts: Int
    public var notBefore: Date
    public var state: State

    public init(id: UUID = UUID(), kind: Kind, path: String, body: Data, createdAt: Date, attempts: Int = 0, notBefore: Date? = nil, state: State = .waiting) {
        self.id = id
        self.kind = kind
        self.path = path
        self.body = body
        self.createdAt = createdAt
        self.attempts = attempts
        self.notBefore = notBefore ?? createdAt
        self.state = state
    }
}

/// Where the queue lives. `FoodRescueStore` keeps it in an encrypted database. Tests keep it in memory.
public protocol OutboxStore: Sendable {
    func save(_ item: OutboxItem) async throws
    func all() async throws -> [OutboxItem]
    func remove(_ id: UUID) async throws
}

public actor MemoryOutboxStore: OutboxStore {
    private var items: [UUID: OutboxItem] = [:]
    public init() {}
    public func save(_ item: OutboxItem) { items[item.id] = item }
    public func all() -> [OutboxItem] { items.values.sorted { ($0.createdAt, $0.id.uuidString) < ($1.createdAt, $1.id.uuidString) } }
    public func remove(_ id: UUID) { items[id] = nil }
}
