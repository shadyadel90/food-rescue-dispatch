import Foundation
import FoodRescueCore
import Observation

@MainActor
@Observable
public final class CaptureModel {
    public var message = ""
    public private(set) var queue: [OutboxItem] = []
    public private(set) var isSyncing = false
    public private(set) var saveFailed = false

    private let engine: SyncEngine
    private let store: any OutboxStore

    public init(engine: SyncEngine, store: any OutboxStore) {
        self.engine = engine
        self.store = store
    }

    public var canSave: Bool { !message.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    /// Saves on the phone first. Sending is a separate step that may happen much later.
    public func save() async {
        guard canSave else { return }
        do {
            try await engine.enqueue(OfferDraft(message: message).outboxItem(at: Date()))
            message = ""
            saveFailed = false
        } catch {
            saveFailed = true
        }
        await sync()
    }

    public func sync() async {
        guard !isSyncing else { return }
        isSyncing = true
        _ = try? await engine.sync()
        queue = (try? await store.all()) ?? queue
        isSyncing = false
    }
}
