import Foundation
import Testing
@testable import FoodRescueCore

@Suite struct OfferTests {
    @Test func everyAnswerOfTheServerIsRead() throws {
        let all = try Fixture.all()
        #expect(all.map(\.role) == [.donor, .dispatcher, .charity, .volunteer, .admin])
        for one in all { #expect(!(one.open + one.closed).isEmpty) }
        let explained = try #require(try Fixture.of(.dispatcher).one)
        #expect(explained.says?.results.count == explained.ruleReport?.results.count)
    }

    @Test func thePhoneAndTheWebAppAgreeOnWhoseTurnItIs() throws {
        for one in try Fixture.all() {
            #expect(one.open.filter { $0.isMine(role: one.role, userId: one.me.id) }.map(\.id) == one.mine)
            #expect((one.open + one.closed).filter { $0.needsColleague(one.me.id) }.map(\.id) == one.colleague)
        }
    }

    @Test func eachRoleGetsTheStepThatFitsTheStatus() throws {
        func steps(_ role: Role) throws -> [Status: Set<String>] {
            let one = try Fixture.of(role)
            return Dictionary(grouping: one.open + one.closed, by: \.status).mapValues { Set($0.map { "\($0.step(for: one.me))" }) }
        }
        let donor = try steps(.donor)
        #expect(donor[.needsInfo] == Set(["stateFacts"]))
        #expect(donor[.claimed] == Set(["showCode"]))
        #expect(donor[.blocked] == Set(["result"]))
        let dispatcher = try steps(.dispatcher)
        #expect(dispatcher[.inReview] == Set(["approve"]))
        #expect(dispatcher[.onHold] == Set(["settle"]))
        #expect(try steps(.charity)[.offered] == Set(["answer"]))
        #expect(try steps(.charity)[.pickedUp] == Set(["showArrival"]))
        #expect(dispatcher[.pickedUp] == Set(["arrivalDesk"]))
        #expect(try steps(.volunteer)[.pickedUp] == Set(["arrive"]))
        #expect(try steps(.volunteer)[.accepted] == Set(["take"]))
        // An admin looks and never decides.
        let admin = try steps(.admin).values.reduce(into: Set<String>()) { $0.formUnion($1) }
        #expect(admin.isDisjoint(with: ["approve", "settle", "answer", "take", "handover", "arrive", "showArrival", "arrivalDesk", "endRun", "receive", "stateFacts"]))
    }

    @Test func aDispatcherWhoStatedTheFactsMayNotApprove() throws {
        let one = try Fixture.of(.dispatcher)
        let offer = try #require(one.open.first { $0.status == .inReview })
        let author = try #require(offer.confirmedBy?.userId)
        #expect(offer.needsColleague(author))
        #expect(!offer.needsColleague(one.me.id))
    }

    @Test func onlyWhatTheRulesAllowTravels() throws {
        for offer in try Fixture.of(.dispatcher).open where offer.status == .onHold { #expect(offer.travelling.isEmpty) }
        let taken = try #require(try Fixture.of(.volunteer).open.first { $0.status == .pickedUp })
        #expect(taken.travelling.map(\.most) == taken.charity.map { Array($0.quantities.values) })
    }

    @Test func aFactThatIsNotKnownIsSentAsNull() throws {
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Command.confirmFacts([.empty()]))) as? [String: Any]
        let line = try #require((sent?["lines"] as? [[String: Any]])?.first)
        #expect(sent?["type"] as? String == "confirmFacts")
        #expect(line.count == 22)
        #expect(line["tempC"] is NSNull)
        #expect(line["review"] is NSNull)
        #expect(line["packaged"] is NSNull)
        #expect(line["allergens"] is NSNull)
    }

    @Test func aStepSaysWhichFactsWereOnTheScreen() throws {
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(SeenCommand(.approve, seen: 3))) as? [String: Any]
        #expect(sent?["type"] as? String == "approve")
        #expect(sent?["seen"] as? Int == 3)
    }

    @Test func aHandoverCarriesWhatTheVolunteerSaw() throws {
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Command.handover(code: "0412", counts: ["l1": 20], spoiled: true, torn: false))) as? [String: Any]
        #expect(sent?["code"] as? String == "0412")
        #expect(sent?["spoilage"] as? [String] == ["damage"])
        #expect(sent?["packagingDamaged"] as? Bool == false)
    }
}

@Suite struct ArrivalTests {
    /// The offer that is on its way in the sample data, with some fields changed.
    private func travelling(_ put: [String: Any] = [:]) throws -> Offer {
        let offer = try #require(try Fixture.of(.charity).open.first { $0.status == .pickedUp })
        var all = try #require(try JSONSerialization.jsonObject(with: JSONEncoder().encode(offer)) as? [String: Any])
        for (key, value) in put { all[key] = value }
        return try JSONDecoder().decode(Offer.self, from: JSONSerialization.data(withJSONObject: all))
    }
    private func arrival(late: Bool = false) -> [String: Any] {
        let results: [[String: Any]] = late ? [["ruleId": "R2", "lineId": "l1", "outcome": "BLOCK", "reason": "out_too_long", "params": ["minutes": 130]]] : []
        return ["at": "2026-12-23T13:55:00.000Z", "how": "code", "by": "x", "report": ["lines": [["lineId": "l1", "decision": late ? "BLOCK" : "ALLOW"]], "results": results] as [String: Any]]
    }
    private func body(_ step: Offer.Signature) throws -> [String: Any] {
        guard case .command(let command) = step else { throw CocoaError(.coderInvalidValue) }
        return try #require(try JSONSerialization.jsonObject(with: JSONEncoder().encode(command)) as? [String: Any])
    }

    @Test func eachRoleHasItsOwnStepAtTheSecondDoor() throws {
        func steps(_ offer: Offer) throws -> [Step] { try [Role.donor, .dispatcher, .charity, .volunteer].map { offer.step(for: try Fixture.of($0).me) } }
        #expect(try steps(travelling()) == [.wait("travelling"), .arrivalDesk, .showArrival, .arrive])
        #expect(try steps(travelling(["arrivalCode": ["attempts": 5, "locked": true] as [String: Any]])) == [.wait("travelling"), .arrivalDesk, .showArrival, .wait("arrival.lockedVolunteer")])
        #expect(try steps(travelling(["arrival": arrival()])) == [.wait("arrived"), .wait("arrived"), .receive, .wait("arrived")])
        // Picked up before there was a second code.
        #expect(try steps(travelling(["arrivalCode": NSNull()])) == [.wait("travelling"), .arrivalDesk, .receive, .wait("travelling")])
        #expect(try steps(travelling(["receiptOverdue": true]))[1] == .endRun)
    }
    @Test func aDispatcherIsNeededWhenTheCodeIsLockedOrNobodySigns() throws {
        #expect(try !travelling().isMine(role: .dispatcher, userId: "x"))
        #expect(try travelling(["receiptOverdue": true]).isMine(role: .dispatcher, userId: "x"))
        #expect(try travelling(["arrivalCode": ["attempts": 5, "locked": true] as [String: Any]]).isMine(role: .dispatcher, userId: "x"))
    }
    @Test func theOldWayOfSigningSendsNoLinesAndNoTime() throws {
        let sent = try JSONSerialization.jsonObject(with: JSONEncoder().encode(Command.receive(true))) as? [String: Any]
        #expect(sent.map { Set($0.keys) } == Set(["type", "result"]))
    }
    @Test func takingLessNeedsAReasonAndTheCodeIsTheTime() throws {
        let offer = try travelling(["arrival": arrival()])
        var sign = Signing(counts: ["l1": 25])
        #expect(offer.signature(sign, good: true) == .missing("arrival.whyFirst"))
        sign.why["l1"] = "damaged"
        let sent = try body(offer.signature(sign, good: true)), line = (sent["lines"] as? [String: [String: Any]])?["l1"]
        #expect(sent["result"] as? String == "received")
        #expect(sent["arrivedAt"] == nil)
        #expect(line?["received"] as? Int == 25)
        #expect(line?["reason"] as? String == "damaged")
    }
    @Test func lateFoodIsNeverSignedFor() throws {
        let offer = try travelling(["arrival": arrival(late: true)])
        #expect(offer.inTime(Signing()).isEmpty)
        let sent = try body(offer.signature(Signing(counts: ["l1": 26]), good: true)), line = (sent["lines"] as? [String: [String: Any]])?["l1"]
        #expect(line?["received"] as? Int == 0)
        #expect(line?.count == 1) // the server knows the reason
    }
    @Test func aloneTheDestinationStatesTheTime() throws {
        let offer = try travelling()
        var sign = Signing(counts: ["l1": 26])
        #expect(offer.signature(sign, good: true) == .missing("arrival.whenFirst"))
        sign.arrivedAt = "2026-12-23T13:50:00.000Z"
        #expect(try body(offer.signature(sign, good: true))["arrivedAt"] as? String == "2026-12-23T13:50:00.000Z")
        let refused = try body(offer.signature(sign, good: false, reason: "quality"))
        #expect(refused["result"] as? String == "rejected")
        #expect((refused["lines"] as? [String: [String: Any]])?["l1"]?["reason"] as? String == "quality")
    }
    @Test func theStatedTimeStaysBetweenThePickupAndNow() throws {
        let offer = try travelling(), now = try #require(Formats.date("2026-12-23T14:00:00.000Z")), first = offer.stepArrival(nil, by: -1, now: now) // picked up at 13:37
        #expect(first == "2026-12-23T14:00:00.000Z")
        #expect(offer.stepArrival(first, by: -1, now: now) == "2026-12-23T13:55:00.000Z")
        #expect(offer.stepArrival(first, by: 1, now: now) == first)
        #expect(offer.stepArrival("2026-12-23T13:38:00.000Z", by: -1, now: now) == "2026-12-23T13:37:00.000Z")
    }
}

@Suite struct FoodTests {
    private func food(_ code: String) -> LineFacts {
        var line = LineFacts.empty()
        line.itemCode = code
        return line
    }
    @Test func breadIsAskedWhatItWasAlwaysAsked() {
        var loaf = food("loaf")
        #expect(loaf.questions() == [.item, .amount, .made, .fillings, .allergens, .packaged, .needsChilling, .packagingDamaged, .leftUnattended, .servedBefore, .homeMade, .spoilage])
        // With cream in it, it has to stay cold, so it is measured. The two bread questions stay, so a wrong tap can be taken back.
        loaf.fillings = ["cream"]
        #expect(loaf.kind == .prepared)
        #expect(loaf.questions().contains(.temperature))
        #expect(loaf.questions().contains(.fillings))
    }
    @Test func foodThatHasToStayColdOrHotIsMeasured() {
        for code in ["cooked_meal", "milk", "raw_fish", "frozen_food", "other"] { #expect(food(code).questions().starts(with: [.item, .amount, .keptAs, .temperature, .minutesOut])) }
        for code in ["fruit", "packaged_food", "drinks"] { #expect(!food(code).questions().contains(.temperature)) }
        #expect(food("cooked_meal").questions().contains(.date))
        var hot = food("cooked_meal")
        hot.keptAs = "hot"
        #expect(!hot.questions().contains(.date))
    }
    @Test func aTemperatureNeedsItsTime() {
        var meal = food("cooked_meal")
        meal.tempC = 4
        #expect(!meal.answers(.temperature))
        meal.tempAt = "2026-12-23T14:00:00.000Z"
        #expect(meal.answers(.temperature))
    }
    @Test func aTemperatureIsReadAsItIsTyped() {
        #expect(LineFacts.temperature("4") == 4)
        #expect(LineFacts.temperature("٦٣٫٥") == 63.5)
        #expect(LineFacts.temperature("\u{2212}18") == -18)
        #expect(LineFacts.temperature("-18,5") == -18.5)
        #expect(LineFacts.temperature("") == nil)
        #expect(LineFacts.temperature("cold") == nil)
    }
    @Test func noDateIsAnAnswerAndAnUnreadLabelIsNot() {
        var milk = food("milk")
        #expect(!milk.answers(.date))
        #expect(milk.answers(.date, saidNoDate: true))
        milk.printedDate = PrintedDate(kind: "unreadable", date: nil)
        #expect(!milk.answers(.date))
        #expect(milk.questions(isLabelUnread: true).contains(.date))
        #expect(!milk.questions(isLabelRead: true).contains(.date))
    }
    @Test func statedFactsCarryNoOldLook() {
        var line = food("cooked_meal")
        line.review = QualityInspection(ok: true)
        line.qualityInspection = QualityInspection(ok: true)
        #expect(line.unreviewed.review == nil)
        #expect(line.unreviewed.qualityInspection == nil)
    }
    @Test func whatWasUnderstoodIsSaidBack() throws {
        let en = Formats(words: .of(.en), timeZone: "Europe/London", country: "GB"), now = try #require(Formats.date("2026-12-23T14:00:00.000Z"))
        var meal = food("cooked_meal")
        (meal.quantity, meal.unit, meal.keptAs, meal.tempC) = (12, "box", "chilled", 4)
        #expect(en.said(meal, now: now) == "Cooked meal, 12 boxes, in a fridge, 4°C")
        #expect(en.moment(daysAgo: 1, halfHour: 13, now: now).map(Formats.iso) == "2026-12-22T06:30:00.000Z")
    }
}

@Suite struct WordsTests {
    @Test func bothLanguagesHaveEveryWord() {
        let ar = Words.of(.ar), en = Words.of(.en)
        #expect(en.keys.count > 300)
        #expect(ar.keys == en.keys)
        #expect(en("wrong", "3") == "That code didn’t match. Tries left: 3.")
    }

    @Test func numbersFollowTheLanguage() {
        let ar = Formats(words: .of(.ar), timeZone: "Africa/Cairo", country: "EG"), en = Formats(words: .of(.en), timeZone: "Europe/London", country: "GB")
        #expect(ar.digits("0412") == "٠٤١٢")
        #expect(Formats.western("٠٤١٢") == "0412")
        #expect(en.amount(1, "tray") == "1 tray")
        #expect(en.amount(2, "tray") == "2 trays")
        #expect(ar.amount(4, "tray").hasSuffix("صواني"))
        #expect(ar.amount(40, "tray").hasSuffix("صينية"))
    }

    @Test func theClockIsTheOneOfTheCity() throws {
        let cairo = Formats(words: .of(.en), timeZone: "Africa/Cairo", country: "GB"), london = Formats(words: .of(.en), timeZone: "Europe/London", country: "GB")
        let now = try #require(Formats.date("2026-12-23T14:00:00.000Z"))
        #expect(london.time(now) == "14:00")
        #expect(cairo.time(now) == "16:00")
        // Half past ten in the evening in London is already tomorrow in Cairo.
        #expect(london.at("2026-12-23T22:30:00.000Z", now: now) == "22:30")
        #expect(cairo.at("2026-12-23T22:30:00.000Z", now: now) != "00:30")
        #expect(Formats.iso(now) == "2026-12-23T14:00:00.000Z")
    }
}
