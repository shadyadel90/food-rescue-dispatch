import Foundation
import Testing
@testable import FoodRescueCore

private actor FakeServer: OfferTransport {
    var answers: [SendOutcome]
    private(set) var keys: [UUID] = []
    private(set) var tokens: [String] = []
    init(_ answers: [SendOutcome]) { self.answers = answers }
    func send(_ item: OutboxItem, token: String) async -> SendOutcome {
        keys.append(item.id)
        tokens.append(token)
        return answers.isEmpty ? .accepted : answers.removeFirst()
    }
}
private actor Counter {
    private(set) var value = 0
    func next() -> Int { value += 1; return value }
}
private let start = Date(timeIntervalSince1970: 1_798_000_000)
private func item(_ offset: TimeInterval = 0) -> OutboxItem { OutboxItem(kind: .offer, path: "v1/offers", body: Data("{}".utf8), createdAt: start + offset) }
private func tokens(_ counter: Counter = Counter()) -> TokenManager {
    TokenManager(now: { start }) { AccessToken(value: "t\(await counter.next())", expiresAt: start + 3600) }
}

@Suite struct SyncEngineTests {
    @Test func anItemLeavesTheQueueOnlyAfterTheServerAcceptsIt() async throws {
        let store = MemoryOutboxStore(), server = FakeServer([.tryLater])
        let engine = SyncEngine(store: store, transport: server, tokens: tokens(), now: { start })
        try await engine.enqueue(item())
        #expect(try await engine.sync() == .init(waiting: 1))
        #expect(await store.all().first?.attempts == 1)
    }

    @Test func aRetryUsesTheSameKey() async throws {
        let store = MemoryOutboxStore(), server = FakeServer([.tryLater, .accepted]), one = item()
        try await store.save(one)
        _ = try await SyncEngine(store: store, transport: server, tokens: tokens(), now: { start }).sync()
        let later = try await SyncEngine(store: store, transport: server, tokens: tokens(), now: { start + 60 }).sync()
        #expect(later == .init(sent: 1))
        #expect(await server.keys == [one.id, one.id])
    }

    @Test func aRefusedItemStaysForAPersonAndDoesNotBlockTheNext() async throws {
        let store = MemoryOutboxStore(), server = FakeServer([.refused(code: 409), .accepted])
        // The clock reads after both items were made, as on a phone, so both are due.
        let engine = SyncEngine(store: store, transport: server, tokens: tokens(), now: { start + 1 })
        try await engine.enqueue(item())
        try await engine.enqueue(item(1))
        #expect(try await engine.sync() == .init(sent: 1, needsAttention: 1))
        #expect(await store.all().first?.state == .needsAttention)
    }

    @Test func anExpiredTokenIsReplacedOnce() async throws {
        let store = MemoryOutboxStore(), server = FakeServer([.unauthorized, .accepted])
        let engine = SyncEngine(store: store, transport: server, tokens: tokens(), now: { start })
        try await engine.enqueue(item())
        #expect(try await engine.sync() == .init(sent: 1))
        #expect(await server.tokens == ["t1", "t2"])
    }

    @Test func theWaitGrowsAndIsCapped() {
        #expect([1, 2, 3, 30].map(SyncEngine.delay(afterAttempts:)) == [5, 10, 20, 600])
    }
}

@Suite struct TokenManagerTests {
    @Test func manyCallersShareOneRefresh() async throws {
        let counter = Counter(), manager = TokenManager(now: { start }) {
            try await Task.sleep(for: .milliseconds(20))
            return AccessToken(value: "t\(await counter.next())", expiresAt: start + 3600)
        }
        let values = try await withThrowingTaskGroup(of: String.self) { group in
            for _ in 0..<20 { group.addTask { try await manager.token() } }
            return try await group.reduce(into: Set<String>()) { $0.insert($1) }
        }
        #expect(values == Set(["t1"]))
        #expect(await counter.value == 1)
    }

    @Test func refusingAnOldTokenKeepsTheNewOne() async throws {
        let manager = tokens()
        let first = try await manager.token()
        await manager.invalidate(first)
        let second = try await manager.token()
        await manager.invalidate(first)
        #expect(try await manager.token() == second)
    }
}

@Test func anOfferCarriesItsQueueKeyAndWritesEmptyFieldsAsNull() throws {
    let draft = OfferDraft(message: "x", photos: [.init(photoId: "p1", kind: "label", text: nil, readable: false, count: nil, suspectedSpoilage: [])])
    let item = try draft.outboxItem(at: start)
    #expect(item.id.uuidString == draft.clientKey)
    #expect(String(decoding: item.body, as: UTF8.self).contains("\"count\":null"))
}
