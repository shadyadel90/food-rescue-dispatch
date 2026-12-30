import Foundation
import Testing
@testable import FoodRescueCore

private actor SentOffers: OfferTransport {
    private(set) var items: [OutboxItem] = []
    private var isDown: Bool
    init(isDown: Bool = false) { self.isDown = isDown }
    func comeBack() { isDown = false }
    func send(_ item: OutboxItem, token: String) -> SendOutcome {
        if isDown { return .tryLater }
        items.append(item)
        return .accepted
    }
}
private final class Clock: @unchecked Sendable { // only the test moves it, between awaits
    var now = Date(timeIntervalSince1970: 1_798_034_400)
}
private final class Seen: @unchecked Sendable { // written once, before the test reads it
    var onMain: Bool?
}

@MainActor
@Suite struct AppModelTests {
    private func model(_ web: FakeWeb, _ session: MemorySessionStore = .init("t"), _ transport: SentOffers = .init(), _ store: MemoryOutboxStore? = .init(), _ clock: Clock = .init()) -> AppModel {
        AppModel(services: .init(client: .fake(web, session), session: session, transport: transport, outbox: { _ in store }, now: { clock.now }), lang: .en)
    }
    private func ready(_ role: Role) async throws -> (FakeWeb, Fixture) {
        let web = FakeWeb(), one = try Fixture.of(role)
        try await web.answer("GET /v1/me", 200, one.me)
        try await web.answer("GET /v1/offers", 200, Page(offers: one.open))
        await web.answer("GET /v1/totals", 200, json: #"{"totals":[]}"#)
        return (web, one)
    }

    @Test func withoutASessionThePersonSignsIn() async {
        let web = FakeWeb(), app = model(web, .init())
        await app.start()
        #expect(app.phase == .signedOut)
        await web.answer("POST /v1/sessions", 401, json: #"{"error":"sign_in_failed"}"#)
        await app.signIn(branch: "london", login: "x", password: "y")
        #expect(app.error == app.words("signInErrors.sign_in_failed"))
        #expect(app.phase == .signedOut)
    }

    /// Opening the store reads the keychain and makes the key of the database. The app may not stand still for that.
    @Test func theStoreIsOpenedAwayFromTheThreadThatDraws() async throws {
        let (web, _) = try await ready(.donor), session = MemorySessionStore("t"), seen = Seen()
        let app = AppModel(services: .init(client: .fake(web, session), session: session, transport: SentOffers(), outbox: { _ in seen.onMain = Thread.isMainThread; return MemoryOutboxStore() }), lang: .en)
        await app.start()
        #expect(seen.onMain == false)
        #expect(app.phase == .ready)
        #expect(app.canWriteOffline)
    }

    @Test func aFirstPasswordHasToBeChangedBeforeAnythingElse() async throws {
        let web = FakeWeb(), one = try Fixture.of(.donor)
        var me = try #require(try JSONSerialization.jsonObject(with: JSONEncoder().encode(one.me)) as? [String: Any])
        me["mustChange"] = true
        await web.answer("GET /v1/me", 200, json: String(decoding: try JSONSerialization.data(withJSONObject: me), as: UTF8.self))
        let app = model(web)
        await app.start()
        #expect(app.phase == .choosePassword)
        #expect(await web.asked.map(\.line) == ["GET /v1/me"])
    }

    @Test func theListsAreSplitByWhoseTurnItIs() async throws {
        let (web, one) = try await ready(.dispatcher), app = model(web)
        await app.start()
        #expect(app.phase == .ready)
        #expect(app.mine.map(\.id) == one.mine)
        #expect(app.mine.count + app.others.count == one.open.count)
        #expect(await web.asked.allSatisfy { $0.token == "Bearer t" })
    }

    @Test func anEndedSessionLeavesNothingOnTheScreen() async throws {
        let (web, one) = try await ready(.charity), session = MemorySessionStore("t"), app = model(web, session)
        await app.start()
        await web.answer("GET /v1/offers/\(one.open[0].id)", 401, json: #"{"error":"sign_in_needed"}"#)
        #expect(await app.offer(one.open[0].id) == nil)
        #expect(app.phase == .signedOut)
        #expect(app.openOffers.isEmpty)
        #expect(app.note == app.words("ended"))
        #expect(await session.token() == nil)
    }

    @Test func anOfferWrittenOfflineWaitsAndIsSentOnceWithItsKey() async throws {
        let (web, _) = try await ready(.donor), transport = SentOffers(isDown: true), store = MemoryOutboxStore(), clock = Clock(), app = model(web, .init("t"), transport, store, clock)
        await app.start()
        let first = await app.submit("  20 plain rolls  ")
        #expect(first.saved && first.offer == nil)
        #expect(app.queue.map(\.message) == ["20 plain rolls"])
        await transport.comeBack()
        clock.now += 60
        await app.sync()
        await app.sync()
        #expect(app.queue.isEmpty)
        #expect(await transport.items.count == 1)
    }

    @Test func aMessageThatIsNoOfferSaysSo() async throws {
        let (web, _) = try await ready(.donor), app = model(web)
        await app.start()
        let result = await app.submit("Are you open on Friday?")
        #expect(result.saved && result.offer == nil)
        #expect(app.error == app.words("notOffer"))
    }

    @Test func withoutASafeStoreNothingIsTakenDown() async throws {
        let (web, _) = try await ready(.donor), transport = SentOffers(), app = model(web, .init("t"), transport, nil)
        await app.start()
        #expect(!app.canWriteOffline)
        #expect(await app.submit("20 plain rolls").saved == false)
        #expect(await transport.items.isEmpty)
    }

    @Test func aRefusedStepShowsTheServersCopyAndTheReason() async throws {
        let (web, one) = try await ready(.volunteer), app = model(web)
        await app.start()
        let offer = try #require(one.open.first { $0.status == .accepted })
        await web.answer("POST /v1/offers/\(offer.id)/commands", 409, json: #"{"error":"already_claimed"}"#)
        #expect(await app.run(.claim, on: offer.id, seen: offer.factsVersion) == nil)
        #expect(app.error == app.words("errors.already_claimed"))
        #expect(await web.asked.last?.query == "lang=en")
    }

    @Test func withoutASignalTheLastListStaysAndSaysSo() async throws {
        let (web, one) = try await ready(.volunteer), app = model(web)
        await app.start()
        await web.goDown(true)
        await app.refresh()
        #expect(app.isOffline)
        #expect(app.openOffers.count == one.open.count)
        #expect(!app.loadFailed)
        await web.goDown(false)
        await app.refresh()
        #expect(!app.isOffline)
    }

    @Test func anAnswerThatArrivesAfterSigningOutIsDropped() async throws {
        let (web, _) = try await ready(.donor), session = MemorySessionStore("t"), app = model(web, session)
        await web.hold("GET /v1/me")
        let late = Task { await app.start() }
        while await !web.asked.contains(where: { $0.line == "GET /v1/me" }) { await Task.yield() }
        await app.signOut()
        await session.save("next")
        await web.letGo()
        await late.value
        #expect(app.me == nil)
        #expect(app.openOffers.isEmpty)
        #expect(await session.token() == "next")
    }

    @Test func aLateRefusalDoesNotSignTheNextPersonOut() async throws {
        let (web, one) = try await ready(.charity), session = MemorySessionStore("t"), app = model(web, session)
        await app.start()
        let line = "GET /v1/offers/\(one.open[0].id)"
        await web.answer(line, 401, json: #"{"error":"sign_in_needed"}"#)
        await web.hold(line)
        let late = Task { await app.offer(one.open[0].id) }
        while await !web.asked.contains(where: { $0.line == line }) { await Task.yield() }
        await app.signOut()
        await session.save("next")
        await web.letGo()
        #expect(await late.value == nil)
        #expect(await session.token() == "next")
    }

    @Test func signingOutForgetsWhatAnAdminSaw() async throws {
        let (web, _) = try await ready(.admin), app = model(web)
        await web.answer("GET /v1/admin/people", 200, json: #"{"people":[{"id":"p1","name":"x","login":"x","role":"donor","branch":"gb.london","closed":false,"mustChange":false,"you":false}]}"#)
        await web.answer("GET /v1/admin/branches", 200, json: #"{"branches":[]}"#)
        await app.start()
        await app.loadPeople()
        #expect(app.people.count == 1)
        await app.signOut()
        #expect(app.people.isEmpty)
        #expect(app.secret == nil)
    }

    @Test func aNewPasswordIsShownOnce() async throws {
        let (web, _) = try await ready(.admin), app = model(web)
        await web.answer("GET /v1/admin/people", 200, json: #"{"people":[]}"#)
        await web.answer("GET /v1/admin/branches", 200, json: #"{"branches":[]}"#)
        await web.answer("POST /v1/admin/people", 201, json: #"{"id":"p1","password":"abcd-efgh-jkmn"}"#)
        await app.start()
        #expect(await app.addPerson(name: "Invented Person", login: " New.One ", role: .volunteer, branch: "gb.london.hackney"))
        #expect(app.secret?.password == "abcd-efgh-jkmn")
        #expect(app.secret?.login == "new.one")
        await web.answer("PATCH /v1/admin/people/p1", 409, json: #"{"error":"last_admin"}"#)
        await app.setClosed(true, Account(id: "p1", name: "x", login: "x", role: .admin, branch: "gb.london", closed: false, mustChange: false, you: false))
        #expect(app.error == app.words("admin.errors.last_admin"))
        #expect(app.secret == nil)
    }

    @Test func openingAnOfferReadsItsNote() async throws {
        func inbox(_ read: Bool) -> String { #"{"unread":\#(read ? 0 : 1),"notes":[{"id":"7","kind":"answer","offer":"o1","request":null,"at":"2026-12-23T13:00:00.000Z","read":\#(read)}]}"# }
        let (web, _) = try await ready(.charity), app = model(web)
        await web.answer("GET /v1/inbox", 200, json: inbox(false))
        await web.answer("POST /v1/inbox/read", 200, json: inbox(true))
        await app.start()
        #expect(app.inbox.unread == 1)
        await app.read("another")
        #expect(app.inbox.unread == 1)
        await app.read("o1")
        #expect(app.inbox.unread == 0)
        let sent = await web.asked.last?.body
        #expect(sent.map { String(decoding: $0, as: UTF8.self) } == #"{"ids":["7"]}"#)
    }

    @Test func theListsLoadAlthoughTheNotesDoNot() async throws {
        let (web, one) = try await ready(.charity), app = model(web)
        await web.answer("GET /v1/inbox", 503, json: "{}")
        await app.start()
        #expect(app.isLoaded)
        #expect(app.openOffers.count == one.open.count)
        #expect(app.inbox == .empty)
    }

    @Test func aRoleThatTheAppDoesNotKnowIsSentToTheWeb() async {
        let web = FakeWeb(), session = MemorySessionStore("t"), app = model(web, session)
        await web.answer("GET /v1/me", 200, json: #"{"id":"a","name":"Sample","role":"applicant","country":"GB","mustChange":false,"now":"2026-12-23T12:00:00.000Z"}"#)
        await app.start()
        #expect(app.phase == .signedOut)
        #expect(app.note == app.words("onTheWeb"))
        #expect(await session.token() == nil)
    }

    @Test func aTimeThatIsTooLateSaysWhichFoodWasStopped() async throws {
        let (web, one) = try await ready(.charity), app = model(web)
        await app.start()
        let offer = try #require(one.open.first { $0.status == .pickedUp })
        await web.answer("POST /v1/offers/\(offer.id)/commands", 409, json: #"{"error":"rules_not_allow","detail":{"lines":["l1"],"results":[{"ruleId":"R2","lineId":"l1","outcome":"BLOCK","reason":"out_too_long","params":{"minutes":130}}]}}"#)
        _ = await app.run(.receive(true), on: offer.id, seen: offer.factsVersion)
        #expect(app.stopped.map(\.lineId) == ["l1"])
        #expect(app.error != nil)
    }

    @Test func aRowNamesTheOtherPlaceAndNeverOnesOwn() async throws {
        let (web, one) = try await ready(.charity), app = model(web)
        await app.start()
        let coming = try #require(one.open.first { $0.status == .pickedUp }), waiting = try #require(one.open.first { $0.status == .claimed })
        #expect(app.whereNow(coming) == nil)
        #expect(app.whereNow(waiting) == app.donor(waiting))
    }
}
