import Foundation

public enum SendOutcome: Sendable, Equatable {
    /// 200 or 201. A repeated offer answers 200 with the first copy.
    case accepted
    /// 401. Get a new token and try once more.
    case unauthorized
    /// 400, 403, 404, 409. Sending it again will not help, so a person must look.
    case refused(code: Int)
    /// No network, 429 or a server error.
    case tryLater
}

public protocol OfferTransport: Sendable {
    func send(_ item: OutboxItem, token: String) async -> SendOutcome
}

/// Empties the queue in the order it was filled. An item leaves the phone's storage only after the server has accepted it.
public actor SyncEngine {
    public struct Summary: Sendable, Equatable {
        public var sent = 0
        public var waiting = 0
        public var needsAttention = 0
        public init(sent: Int = 0, waiting: Int = 0, needsAttention: Int = 0) {
            self.sent = sent
            self.waiting = waiting
            self.needsAttention = needsAttention
        }
    }

    private let store: any OutboxStore
    private let transport: any OfferTransport
    private let tokens: TokenManager
    private let now: @Sendable () -> Date
    private var running: Task<Summary, any Error>?

    public init(store: any OutboxStore, transport: any OfferTransport, tokens: TokenManager, now: @escaping @Sendable () -> Date = { Date() }) {
        self.store = store
        self.transport = transport
        self.tokens = tokens
        self.now = now
    }

    public func enqueue(_ item: OutboxItem) async throws {
        try await store.save(item)
    }

    /// Two calls at once share one run, so an item is never sent by both.
    public func sync() async throws -> Summary {
        if let running { return try await running.value }
        let task = Task { try await self.drain() }
        running = task
        defer { running = nil }
        return try await task.value
    }

    private func drain() async throws -> Summary {
        var summary = Summary()
        let items = try await store.all()
        for item in items {
            if item.state == .needsAttention { summary.needsAttention += 1; continue }
            if item.notBefore > now() { summary.waiting += 1; continue }
            let outcome = await deliver(item)
            switch outcome {
            case .accepted:
                try await store.remove(item.id)
                summary.sent += 1
            case .refused:
                var kept = item
                kept.attempts += 1
                kept.state = .needsAttention
                try await store.save(kept)
                summary.needsAttention += 1
            case .unauthorized, .tryLater:
                var kept = item
                kept.attempts += 1
                kept.notBefore = now().addingTimeInterval(Self.delay(afterAttempts: kept.attempts))
                try await store.save(kept)
                summary.waiting += 1
            }
        }
        return summary
    }

    private func deliver(_ item: OutboxItem) async -> SendOutcome {
        for _ in 0..<2 {
            guard let token = try? await tokens.token() else { return .tryLater }
            let outcome = await transport.send(item, token: token)
            if outcome != .unauthorized { return outcome }
            await tokens.invalidate(token)
        }
        return .unauthorized
    }

    /// 5, 10, 20 seconds and so on, up to 10 minutes.
    static func delay(afterAttempts n: Int) -> TimeInterval {
        min(600, 5 * pow(2, Double(min(n, 10) - 1)))
    }
}
