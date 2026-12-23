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
        #expect(try steps(.charity)[.pickedUp] == Set(["receive"]))
        #expect(try steps(.volunteer)[.accepted] == Set(["take"]))
        // An admin looks and never decides.
        let admin = try steps(.admin).values.reduce(into: Set<String>()) { $0.formUnion($1) }
        #expect(admin.isDisjoint(with: ["approve", "settle", "answer", "take", "handover", "receive", "stateFacts"]))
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
        #expect(line.count == 17)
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

@Suite struct WordsTests {
    @Test func bothLanguagesHaveEveryWord() {
        let ar = Words.of(.ar), en = Words.of(.en)
        #expect(en.keys.count > 300)
        #expect(ar.keys == en.keys)
        #expect(en("wrong", "3") == "That code is wrong. Tries left: 3.")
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
