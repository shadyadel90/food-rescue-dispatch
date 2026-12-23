import Foundation

public struct AccessToken: Sendable, Equatable {
    public let value: String
    public let expiresAt: Date
    public init(value: String, expiresAt: Date) {
        self.value = value
        self.expiresAt = expiresAt
    }
}

/// Hands out a valid token. When many requests need a new one at the same time, only one refresh runs and all of them wait for it.
public actor TokenManager {
    public typealias Refresh = @Sendable () async throws -> AccessToken

    private let refresh: Refresh
    private let now: @Sendable () -> Date
    private let margin: TimeInterval
    private var current: AccessToken?
    private var running: Task<AccessToken, any Error>?

    public init(margin: TimeInterval = 60, now: @escaping @Sendable () -> Date = { Date() }, refresh: @escaping Refresh) {
        self.margin = margin
        self.now = now
        self.refresh = refresh
    }

    public func token() async throws -> String {
        if let current, current.expiresAt.timeIntervalSince(now()) > margin { return current.value }
        if let running { return try await running.value.value }
        let task = Task { [refresh] in try await refresh() }
        running = task
        defer { running = nil }
        let fresh = try await task.value
        current = fresh
        return fresh.value
    }

    /// Call this with the token the server refused. A newer token that arrived in the meantime is kept.
    public func invalidate(_ refused: String) {
        if current?.value == refused { current = nil }
    }
}
