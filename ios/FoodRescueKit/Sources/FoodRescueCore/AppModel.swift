import Foundation
import Observation

/// What the app knows and does, without a single view, so `swift test` covers it on a Mac.
@MainActor
@Observable
public final class AppModel {
    public enum Phase: Equatable, Sendable { case starting, signedOut, choosePassword, ready }
    /// What differs between the real app and a test.
    public struct Services: Sendable {
        public var client: APIClient
        public var session: any SessionStore
        public var transport: any OfferTransport
        /// One queue for each person, so an offer written by one is never sent in the name of another who signs in on the same phone.
        public var outbox: @Sendable (_ userId: String) -> (any OutboxStore)?
        public var now: @Sendable () -> Date
        public init(client: APIClient, session: any SessionStore, transport: any OfferTransport, outbox: @escaping @Sendable (String) -> (any OutboxStore)?, now: @escaping @Sendable () -> Date = { Date() }) {
            self.client = client
            self.session = session
            self.transport = transport
            self.outbox = outbox
            self.now = now
        }
    }
    public private(set) var phase = Phase.starting
    public private(set) var me: Me?
    public private(set) var openOffers: [Offer] = []
    public private(set) var closedOffers: [Offer] = []
    public private(set) var totals: [DayTotal] = []
    public private(set) var queue: [OutboxItem] = []
    /// What waits for the person.
    public private(set) var inbox = Inbox.empty
    public private(set) var isLoaded = false
    public private(set) var loadFailed = false
    public private(set) var trace: String?
    public private(set) var isOffline = false
    public private(set) var isBusy = false
    public private(set) var canWriteOffline = false
    /// The last step was refused because someone changed the facts in the meantime.
    public private(set) var factsMoved = false
    /// What the arrival check stopped in the last step.
    public private(set) var stopped: [Offer.Report.Result] = []
    public private(set) var seenAt: Date?
    public var note: String?
    public var error: String?
    public var lang: Lang { didSet { if lang != oldValue { langChanged(lang) } } }

    private let services: Services
    private let langChanged: @Sendable (Lang) -> Void
    /// Goes up with each sign-in and sign-out, so an answer to the last person never reaches the next one.
    private var turn = 0
    private var next: String?
    private var skew: TimeInterval = 0
    private var store: (any OutboxStore)?
    private var engine: SyncEngine?

    public init(services: Services, lang: Lang, langChanged: @escaping @Sendable (Lang) -> Void = { _ in }) {
        self.services = services
        self.lang = lang
        self.langChanged = langChanged
    }

    public var words: Words { .of(lang) }
    /// The server's clock is the one that counts.
    public var now: Date { services.now().addingTimeInterval(skew) }
    public var formats: Formats { Formats(words: words, timeZone: me?.place.timeZone ?? "UTC", country: me?.country ?? "GB") }
    public var hasOlder: Bool { next != nil }
    public var mine: [Offer] { me.map { me in openOffers.filter { $0.isMine(role: me.role, userId: me.id) } } ?? [] }
    public var others: [Offer] { me.map { me in openOffers.filter { !$0.isMine(role: me.role, userId: me.id) } } ?? [] }
    public func donor(_ offer: Offer) -> String { me?.parties[offer.donorId] ?? offer.place?.donor ?? me?.place.donor ?? "" }
    /// Empty while no place is chosen. The place of the person is never shown in its stead where there are several.
    public func receiver(_ offer: Offer) -> String {
        if let name = offer.receiverId.flatMap({ me?.parties[$0] }) ?? offer.place?.receiver { return name }
        guard let place = me?.place, place.several == nil else { return "" }
        return place.receiver
    }
    /// The name of the place that a row is about, unless it is the person's own.
    public func whereNow(_ offer: Offer) -> String? {
        let atSource = offer.status.isDraft || [.onHold, .blocked, .inReview, .claimed].contains(offer.status)
        let name = atSource ? donor(offer) : receiver(offer)
        let own: Role = atSource ? .donor : .charity
        if me?.role == own || name.isEmpty { return nil }
        return name
    }

    // MARK: Signing in

    public func start() async {
        let mine = turn
        guard let token = await services.session.token() else {
            if mine == turn { phase = .signedOut }
            return
        }
        do {
            let me = try await services.client.me()
            guard mine == turn else { return }
            self.me = me
            if let server = Formats.date(me.now) { skew = server.timeIntervalSince(services.now()) }
            if me.mustChange { phase = .choosePassword; return }
            // The keychain and the encrypted database are opened away from the thread that draws. Making the key of the database is slow on purpose, and on a busy phone the app stood still for it.
            let open = services.outbox, owner = me.id
            let store = await Task.detached(priority: .userInitiated) { open(owner) }.value
            guard mine == turn else { return }
            prepareOutbox(store, token: token)
            phase = .ready
            await sync()
            await refresh()
        } catch {
            guard mine == turn, let error = error as? APIError else { return }
            if error.endsSession { await leave(note: words("ended")); return }
            if error.code == "web" { await leave(note: words("onTheWeb")); return }
            loadFailed = true
            isOffline = error.isOffline
            trace = error.trace
            phase = .ready
        }
    }
    private func prepareOutbox(_ store: (any OutboxStore)?, token: String) {
        self.store = store
        canWriteOffline = store != nil
        // There is no refresh on the server: a session lasts eight hours. The queue only ever uses the token of the person who wrote it.
        let tokens = TokenManager(now: services.now) { AccessToken(value: token, expiresAt: .distantFuture) }
        engine = store.map { SyncEngine(store: $0, transport: services.transport, tokens: tokens, now: services.now) }
    }
    public func signIn(branch: String, login: String, password: String) async {
        isBusy = true
        defer { isBusy = false }
        error = nil
        note = nil
        do { try await services.client.signIn(branch: branch.trimmed.lowercased(), login: login.trimmed, password: password) } catch {
            let code = (error as? APIError)?.code ?? "other"
            self.error = words.has("signInErrors.\(code)") ? words("signInErrors.\(code)") : words("signInErrors.other")
            return
        }
        await start()
    }
    public func signOut() async { await leave(note: nil) }
    private func leave(note: String?) async {
        turn += 1
        await services.client.signOut()
        me = nil; openOffers = []; closedOffers = []; totals = []; queue = []; next = nil; store = nil; engine = nil
        people = []; branches = []; secret = nil; factsMoved = false; canWriteOffline = false; skew = 0
        inbox = .empty; stopped = []
        isLoaded = false; loadFailed = false; isOffline = false; seenAt = nil; trace = nil; error = nil
        self.note = note
        phase = .signedOut
    }
    /// Every session from before ends on the server, so the person signs in again with the new password.
    public func changePassword(old: String, fresh: String) async -> Bool {
        isBusy = true
        defer { isBusy = false }
        error = nil
        do {
            try await services.client.changePassword(old: old, fresh: fresh)
            await leave(note: words("chosen"))
            return true
        } catch {
            // A wrong old password is a 409, so a 401 always means that the session is over.
            if (error as? APIError)?.endsSession == true { await leave(note: words("ended")); return false }
            let code = (error as? APIError)?.code ?? "other"
            self.error = words.has("passwordErrors.\(code)") ? words("passwordErrors.\(code)") : words("passwordErrors.other")
            return false
        }
    }

    // MARK: Lists

    public func refresh() async {
        guard let me, phase == .ready else { return }
        let mine = turn
        do {
            async let first = services.client.offers()
            async let done = services.client.offers(closed: true)
            async let waiting = try? await services.client.inbox() // without the notes the lists still show
            let (a, b) = try await (first, done)
            let days = me.role == .dispatcher || me.role == .admin ? try await services.client.totals() : []
            let notes = await waiting
            guard mine == turn else { return }
            if let notes { inbox = notes }
            totals = days
            openOffers = a.offers
            closedOffers = b.offers
            next = b.next
            isLoaded = true; loadFailed = false; isOffline = false; trace = nil
            seenAt = Formats.date(a.now)
            if let server = seenAt { skew = server.timeIntervalSince(services.now()) }
        } catch { if mine == turn, !Task.isCancelled { await listFailed(error) } } // leaving the app cancels the request, and that is not a lost signal
    }
    public func loadOlder() async {
        guard let from = next else { return }
        let mine = turn
        do {
            let page = try await services.client.offers(closed: true, before: from)
            guard mine == turn else { return }
            closedOffers += page.offers.filter { new in !closedOffers.contains { $0.id == new.id } }
            next = page.next
        } catch { if mine == turn { await listFailed(error) } }
    }
    private func listFailed(_ error: any Error) async {
        guard let error = error as? APIError else { return }
        if error.endsSession { await leave(note: words("ended")); return }
        isOffline = error.isOffline
        trace = error.trace
        if !isLoaded { loadFailed = true }
    }

    // MARK: One offer

    public func offer(_ id: String) async -> Offer? {
        let mine = turn
        do {
            let found = try await services.client.offer(id, lang)
            return mine == turn ? found : nil
        } catch {
            if mine == turn { await say(error) }
            return nil
        }
    }
    public func handoverCode(_ id: String) async -> String? { try? await services.client.handoverCode(id) }
    public func arrivalCode(_ id: String) async -> String? { try? await services.client.arrivalCode(id) }
    /// Opening what a note is about reads it. Without an id, every note is read. A lost answer only leaves them unread.
    public func read(_ about: String? = nil) async {
        let ids = inbox.notes.filter { !$0.read && (about == nil || $0.offer == about) }.map(\.id)
        guard !ids.isEmpty else { return }
        let mine = turn
        guard let left = try? await services.client.readNotes(ids), mine == turn else { return }
        inbox = left
    }

    /// Runs one step. A refusal can still change the offer, such as a counted wrong code, so the server's copy is returned then too.
    /// `seen` is the version of the facts that the person was looking at.
    public func run(_ command: Command, on id: String, seen: Int) async -> Offer? {
        guard !isBusy else { return nil }
        isBusy = true
        defer { isBusy = false }
        error = nil
        note = nil
        factsMoved = false
        stopped = []
        let mine = turn
        do {
            let offer = try await services.client.run(command, on: id, seen: seen, lang)
            guard mine == turn else { return nil }
            await refresh()
            return offer
        } catch {
            guard mine == turn else { return nil }
            factsMoved = (error as? APIError)?.code == "facts_changed"
            stopped = (error as? APIError)?.stopped ?? []
            await say(error)
            return (error as? APIError)?.offer
        }
    }
    private func say(_ error: any Error) async {
        guard let error = error as? APIError else { self.error = words("errors.other"); return }
        if error.endsSession { await leave(note: words("ended")); return }
        switch error.code {
        case "offline":
            isOffline = true
            self.error = words("needsNet")
        case "wrong_code", "handover_locked": self.error = nil // shown beside the box it belongs to
        case "rules_not_allow" where me?.role == .dispatcher: self.error = words("errors.stale")
        case "rules_not_allow" where me?.role == .volunteer: self.error = words("errors.door")
        case "not_found": self.error = words("notHere")
        default: self.error = words.has("errors.\(error.code)") ? words("errors.\(error.code)") : words("errors.other")
        }
    }

    // MARK: Writing an offer

    /// Saves on the phone first and then sends, so a lost signal never loses an offer. Returns the offer to open, when there is one.
    public func submit(_ message: String) async -> (saved: Bool, offer: String?) {
        guard !isBusy, !message.trimmed.isEmpty, let engine else { return (false, nil) }
        let mine = turn
        isBusy = true
        defer { isBusy = false }
        error = nil
        note = nil
        let draft = OfferDraft(message: message.trimmed)
        do { try await engine.enqueue(draft.outboxItem(at: services.now())) } catch {
            self.error = words("saveFailed")
            return (false, nil)
        }
        await sync()
        guard mine == turn else { return (true, nil) }
        if queue.contains(where: { $0.id.uuidString == draft.clientKey }) { return (true, nil) }
        await refresh()
        guard mine == turn else { return (true, nil) }
        if let made = openOffers.first(where: { $0.clientKey.caseInsensitiveCompare(draft.clientKey) == .orderedSame }) {
            note = made.draftLines.isEmpty ? nil : words("sent")
            return (true, made.id)
        }
        if !isOffline && trace == nil { error = words("notOffer") } // a list that failed to load proves nothing
        return (true, nil)
    }
    public func sync() async {
        guard let engine, let store else { return }
        let mine = turn
        _ = try? await engine.sync()
        let left = try? await store.all()
        guard mine == turn, let left else { return }
        queue = left
    }
    public func removeFromQueue(_ item: OutboxItem) async {
        guard let store else { return }
        let mine = turn
        try? await store.remove(item.id)
        let left = try? await store.all()
        guard mine == turn, let left else { return }
        queue = left
    }

    // MARK: Admin

    public private(set) var people: [Account] = []
    public private(set) var branches: [Branch] = []
    /// Shown until the admin moves on, and kept nowhere.
    public var secret: (login: String, password: String)?

    public func loadPeople() async {
        let mine = turn
        do {
            async let p = services.client.people()
            async let b = services.client.branches()
            let (all, places) = try await (p, b)
            guard mine == turn else { return }
            people = all
            branches = places
        } catch { if mine == turn { await adminSay(error) } }
    }
    public func addPerson(name: String, login: String, role: Role, branch: String) async -> Bool {
        await manage { client in
            let login = login.trimmed.lowercased(), password = try await client.addPerson(name: name.trimmed, login: login, role: role, branch: branch)
            self.secret = (login, password)
        }
    }
    public func newPassword(for person: Account) async {
        _ = await manage { client in
            let password = try await client.newPassword(for: person.id)
            self.secret = (person.login ?? "", password)
        }
    }
    public func setClosed(_ closed: Bool, _ person: Account) async { _ = await manage { try await $0.setClosed(closed, person: person.id) } }

    private func manage(_ work: (APIClient) async throws -> Void) async -> Bool {
        guard !isBusy else { return false }
        isBusy = true
        defer { isBusy = false }
        error = nil
        secret = nil
        let mine = turn
        do { try await work(services.client) } catch {
            if mine == turn { await adminSay(error) }
            return false
        }
        guard mine == turn else { secret = nil; return false }
        await loadPeople()
        return true
    }
    private func adminSay(_ error: any Error) async {
        guard let error = error as? APIError else { return }
        if error.endsSession { await leave(note: words("ended")); return }
        self.error = words.has("admin.errors.\(error.code)") ? words("admin.errors.\(error.code)") : words("admin.errors.other")
    }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
}
