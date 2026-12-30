import Foundation

public enum Role: String, Codable, Sendable, CaseIterable { case donor, dispatcher, charity, volunteer, admin }

public enum Status: String, Codable, Sendable, CaseIterable {
    case captured = "CAPTURED", needsInfo = "NEEDS_INFO", readBack = "READ_BACK", onHold = "ON_HOLD", blocked = "BLOCKED"
    case inReview = "IN_REVIEW", offered = "OFFERED", declined = "DECLINED", accepted = "ACCEPTED", claimed = "CLAIMED"
    case pickedUp = "PICKED_UP", received = "RECEIVED", rejected = "REJECTED", expired = "EXPIRED", cancelled = "CANCELLED"

    public var isClosed: Bool { [.blocked, .declined, .received, .rejected, .expired, .cancelled].contains(self) }
    public var isDraft: Bool { [.captured, .needsInfo, .readBack].contains(self) }
}

public enum Decision: String, Codable, Sendable { case allow = "ALLOW", hold = "HOLD", block = "BLOCK" }
/// What one rule said. The server can also answer "PASS", which is not a decision about an offer.
public enum RuleOutcome: String, Codable, Sendable { case pass = "PASS", hold = "HOLD", block = "BLOCK", allow = "ALLOW" }

public struct PrintedDate: Codable, Sendable, Equatable {
    public var kind: String
    public var date: String?
    public init(kind: String, date: String?) {
        self.kind = kind
        self.date = date
    }
    private enum Key: String, CodingKey { case kind, date }
    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(kind, forKey: .kind)
        try c.encode(date, forKey: .date)
    }
}

public struct QualityInspection: Codable, Sendable, Equatable {
    public var ok: Bool
    public init(ok: Bool) { self.ok = ok }
}

/// One item. `nil` always means "not known" and never "no", so it is sent as null and never left out.
public struct LineFacts: Codable, Sendable, Equatable, Identifiable {
    public var lineId: String
    public var itemCode: String?
    public var quantity: Int?
    public var unit: String?
    public var fillings: [String]?
    public var needsChilling: Bool?
    public var bakedAt: String?
    public var printedDate: PrintedDate?
    public var allergens: [String]?
    public var allergenCheckExhausted: Bool
    public var packaged: Bool?
    public var packagingDamaged: Bool?
    public var leftUnattended: Bool?
    public var servedBefore: Bool?
    public var homeMade: Bool?
    public var spoilage: [String]?
    public var qualityInspection: QualityInspection?
    /// The next four are asked only for food that has to stay cold, frozen or hot. A person measures them. No reader ever fills in a temperature.
    public var keptAs: String?
    public var tempC: Double?
    public var tempAt: String?
    public var minutesOut: Int?
    /// A dispatcher's look at food that no official rule clears.
    public var review: QualityInspection?
    public var id: String { lineId }

    public static func empty(_ lineId: String = "l1") -> LineFacts { LineFacts(lineId: lineId, allergenCheckExhausted: false) }

    init(lineId: String, allergenCheckExhausted: Bool) {
        self.lineId = lineId
        self.allergenCheckExhausted = allergenCheckExhausted
    }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(lineId, forKey: .lineId)
        try c.encode(itemCode, forKey: .itemCode)
        try c.encode(quantity, forKey: .quantity)
        try c.encode(unit, forKey: .unit)
        try c.encode(fillings, forKey: .fillings)
        try c.encode(needsChilling, forKey: .needsChilling)
        try c.encode(bakedAt, forKey: .bakedAt)
        try c.encode(printedDate, forKey: .printedDate)
        try c.encode(allergens, forKey: .allergens)
        try c.encode(allergenCheckExhausted, forKey: .allergenCheckExhausted)
        try c.encode(packaged, forKey: .packaged)
        try c.encode(packagingDamaged, forKey: .packagingDamaged)
        try c.encode(leftUnattended, forKey: .leftUnattended)
        try c.encode(servedBefore, forKey: .servedBefore)
        try c.encode(homeMade, forKey: .homeMade)
        try c.encode(spoilage, forKey: .spoilage)
        try c.encode(qualityInspection, forKey: .qualityInspection)
        try c.encode(keptAs, forKey: .keptAs)
        try c.encode(tempC, forKey: .tempC)
        try c.encode(tempAt, forKey: .tempAt)
        try c.encode(minutesOut, forKey: .minutesOut)
        try c.encode(review, forKey: .review)
    }
}

public struct Offer: Codable, Sendable, Equatable, Identifiable {
    public struct Signed: Codable, Sendable, Equatable { public let userId: String }
    public struct Warning: Codable, Sendable, Equatable, Identifiable {
        public let id: String
        public let code: String
        public let lineId: String?
        public let resolvedBy: String?
    }
    public struct Report: Codable, Sendable, Equatable {
        public struct Line: Codable, Sendable, Equatable {
            public let lineId: String
            public let decision: Decision
        }
        public struct Result: Codable, Sendable, Equatable {
            public let ruleId: String
            public let lineId: String?
            public let outcome: RuleOutcome
            public let reason: String
        }
        public let decision: Decision
        public let lines: [Line]
        public let results: [Result]
    }
    public struct Approval: Codable, Sendable, Equatable { public let dispatcherId: String }
    public struct Charity: Codable, Sendable, Equatable { public let quantities: [String: Int] }
    public struct Claim: Codable, Sendable, Equatable { public let volunteerId: String }
    public struct Handover: Codable, Sendable, Equatable {
        public let attempts: Int
        public let locked: Bool
        public let counts: [String: Int]?
        public let at: String?
    }
    /// The code of the second door. The server never sends the code itself here.
    public struct SecondCode: Codable, Sendable, Equatable {
        public let attempts: Int
        public let locked: Bool
    }
    public struct Arrival: Codable, Sendable, Equatable {
        public struct Check: Codable, Sendable, Equatable {
            public let lines: [Report.Line]
            /// Only what stops an item.
            public let results: [Report.Result]
        }
        public let at: String
        /// "code", "stated" or "signed".
        public let how: String
        public let report: Check
    }
    public struct Receipt: Codable, Sendable, Equatable {
        public struct Line: Codable, Sendable, Equatable {
            public let received: Int
            public let refused: Int
            public let reason: String?
        }
        public let at: String
        public let result: String
        public let lines: [String: Line]?
    }
    public struct Closure: Codable, Sendable, Equatable { public let reason: String }
    public struct Event: Codable, Sendable, Equatable {
        public struct Actor: Codable, Sendable, Equatable {
            public let kind: String
            public let role: Role?
        }
        public let seq: Int
        public let at: String
        public let type: String
        public let actor: Actor
    }
    /// The server's own sentences for the rule results and the warnings, in the language that was asked for.
    /// They are written in one place, so the phone and the web app never explain a rule in two ways.
    public struct Says: Codable, Sendable, Equatable {
        public let results: [String]
        public let warnings: [String]
    }

    public let id: String
    /// The bakery, the charity and the times of this offer. Someone who works above the branches sees offers of several.
    public let place: Me.Place?
    public let clientKey: String
    public let donorId: String
    public let receiverId: String?
    public let capturedAt: String
    public let status: Status
    public let draftLines: [LineFacts]
    public let lines: [LineFacts]
    public let confirmedBy: Signed?
    public let factsVersion: Int
    public let warnings: [Warning]
    /// Text that reads like an order to the system. The server sends it to a dispatcher only.
    public let orders: [String]?
    public let ruleReport: Report?
    public let approval: Approval?
    public let charity: Charity?
    public let claim: Claim?
    public let handover: Handover?
    public let events: [Event]
    public let says: Says?
    /// The second code, which the destination shows and the volunteer types. A run from before it has none.
    public let arrivalCode: SecondCode?
    public let arrival: Arrival?
    public let receipt: Receipt?
    public let receiptOverdue: Bool?
    public let closure: Closure?
    /// Until when the destination may answer, while another one is left to ask.
    public let answerBy: String?
    /// In practice nobody stands at the door, so the server says what the made-up partner says.
    public let told: String?

    /// What a person confirmed, or the reader's draft until somebody has.
    public var shown: [LineFacts] { confirmedBy == nil ? draftLines : lines }
    public var openWarnings: [Warning] { warnings.filter { $0.resolvedBy == nil } }

    public struct Travelling: Sendable, Equatable, Identifiable {
        public let line: LineFacts
        /// The most that can be asked for now.
        public let most: Int
        public var id: String { line.lineId }
    }
    /// The items that may travel.
    public var travelling: [Travelling] {
        let allowed = Set(ruleReport?.lines.filter { $0.decision == .allow }.map(\.lineId) ?? [])
        return lines.compactMap { line in
            if let charity { return charity.quantities[line.lineId].map { Travelling(line: line, most: $0) } }
            return allowed.contains(line.lineId) ? Travelling(line: line, most: line.quantity ?? 0) : nil
        }
    }
    /// What was counted at the first door, without the items that nobody took.
    public var carried: [Travelling] {
        lines.compactMap { line in
            guard let count = handover?.counts?[line.lineId], count > 0 else { return nil }
            return Travelling(line: line, most: count)
        }
    }
    public func says(_ warning: Warning) -> String? {
        guard let i = warnings.firstIndex(of: warning), let texts = says?.warnings, texts.indices.contains(i) else { return nil }
        return texts[i]
    }
}

public struct Me: Codable, Sendable, Equatable {
    public struct Place: Codable, Sendable, Equatable {
        public struct Several: Codable, Sendable, Equatable { public let type: String }
        public let timeZone: String
        public let donor: String
        public let receiver: String
        public let closes: String?
        public let pickupAt: String
        public let dropoffAt: String
        public let meters: Double
        /// Only there where food can go to more than one place.
        public let several: Several?
    }
    public struct Practice: Codable, Sendable, Equatable { public let partners: [String] }
    public let id: String
    public let name: String
    public let role: Role
    public let country: String
    public let branch: String
    public let mustChange: Bool
    public let now: String
    public let place: Place
    public let parties: [String: String]
    public let reader: String
    /// An admin has not said yet where this person belongs.
    public let noPlace: Bool?
    /// This is a practice area.
    public let practice: Practice?
}

/// What waits for the person. A note says what to do, and nothing about the food, a place or a person.
public struct Inbox: Codable, Sendable, Equatable {
    public struct Note: Codable, Sendable, Equatable, Identifiable {
        public let id: String
        public let kind: String
        public let offer: String?
        public let at: String
        public let read: Bool
    }
    public let unread: Int
    public let notes: [Note]
    public static let empty = Inbox(unread: 0, notes: [])
}

public struct DayTotal: Codable, Sendable, Equatable {
    public let day: String
    public let status: Status
    public let n: Int
}
public struct Account: Codable, Sendable, Equatable, Identifiable {
    public let id: String
    public let name: String
    public let login: String?
    public let role: Role
    public let branch: String
    public let closed: Bool
    public let mustChange: Bool
    public let you: Bool
}
public struct Branch: Codable, Sendable, Equatable, Identifiable {
    public struct Party: Codable, Sendable, Equatable {
        public let id: String
        public let name: String
    }
    public let path: String
    public let code: String?
    public let people: Int
    public let donor: Party?
    public let receiver: Party?
    public var id: String { path }
}
