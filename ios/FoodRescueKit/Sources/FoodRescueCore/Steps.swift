import Foundation

/// What the person who is signed in can do with an offer now. It decides only what to draw. The server decides what is allowed.
public enum Step: Sendable, Equatable {
    /// Nothing to do. The text is a key in `Words`.
    case wait(String)
    case closed
    case result
    case stateFacts
    case offerToState
    case settle
    case approve
    case colleague
    case answer
    case take
    case showCode
    case runDesk
    case handover
    /// The volunteer types the code of the destination.
    case arrive
    /// The destination reads its code out, or signs alone.
    case showArrival
    case arrivalDesk
    /// Nobody signed in time.
    case endRun
    case receive
}

extension Offer {
    public func step(for me: Me) -> Step {
        if status.isClosed { return status == .blocked ? .result : .closed }
        switch status {
        case .captured, .needsInfo, .readBack:
            return me.role == .donor ? .stateFacts : me.role == .dispatcher ? .offerToState : .wait("waits.donor")
        case .onHold: return me.role == .dispatcher ? .settle : .result
        case .inReview: return me.role != .dispatcher ? .result : needsColleague(me.id) ? .colleague : .approve
        case .offered: return me.role == .charity ? .answer : .wait("waits.charity")
        case .accepted: return me.role == .volunteer ? .take : .wait("waits.volunteer")
        case .claimed:
            let locked = handover?.locked == true
            switch me.role {
            case .donor: return locked ? .wait("locked") : .showCode
            case .dispatcher: return .runDesk
            case .volunteer: return locked ? .wait("locked") : .handover
            default: return .wait("settled")
            }
        case .pickedUp:
            let hasCode = arrival == nil && arrivalCode != nil, locked = arrivalCode?.locked == true
            switch me.role {
            case .charity: return hasCode ? .showArrival : .receive
            case .volunteer where hasCode: return locked ? .wait("arrival.lockedVolunteer") : .arrive
            case .dispatcher where receiptOverdue == true: return .endRun
            case .dispatcher where arrival == nil: return .arrivalDesk
            default: return arrival == nil ? .wait("travelling") : .wait("arrived")
            }
        default: return .closed
        }
    }

    /// Stating a fact and settling a doubt are both judgements about safety, so a second person approves after either.
    public func needsColleague(_ userId: String) -> Bool {
        confirmedBy?.userId == userId || warnings.contains { $0.resolvedBy == userId }
    }

    /// Is this offer waiting for this person?
    public func isMine(role: Role, userId: String) -> Bool {
        switch role {
        case .donor: return status.isDraft || status == .onHold || status == .claimed
        case .dispatcher:
            if status == .claimed { return handover?.locked == true }
            if status == .pickedUp { return receiptOverdue == true || (arrival == nil && arrivalCode?.locked == true) }
            return status == .inReview || status == .onHold
        case .charity: return status == .offered || status == .pickedUp
        case .volunteer: return claim?.volunteerId == userId && (status == .claimed || status == .pickedUp)
        case .admin: return false
        }
    }

    /// The baker may withdraw until the food is on its way to a volunteer. So may a dispatcher.
    public func canWithdraw(_ role: Role) -> Bool {
        (role == .donor || role == .dispatcher) && !status.isClosed && ![.claimed, .pickedUp].contains(status)
    }
}

/// The codes of the server. A test in the repository compares them.
public enum Reasons {
    public static let refuse = ["quality", "temperature", "damaged", "missing", "not_needed", "other"]
    public static let close = ["no_answer", "not_delivered", "other"]
}

/// What the destination says when it signs.
public struct Signing: Sendable, Equatable {
    /// Without the volunteer's phone. The destination then states the time.
    public var isAlone = false
    public var isRefusing = false
    public var counts: [String: Int]
    public var why: [String: String] = [:]
    public var arrivedAt: String?
    /// What the server stopped for the time that was stated.
    public var late: [Offer.Report.Result] = []
    public init(counts: [String: Int] = [:]) { self.counts = counts }
}

extension Offer {
    /// The command to send, or the key of the words that say what is missing.
    public enum Signature: Sendable, Equatable { case command(Command), missing(String) }

    /// What the arrival check stopped: from the code, or else from the time that somebody stated.
    public func late(_ sign: Signing) -> [Report.Result] { arrival?.report.results ?? sign.late }
    /// The items that can be signed for.
    public func inTime(_ sign: Signing) -> [Travelling] {
        let stopped = Set(late(sign).compactMap(\.lineId))
        return carried.filter { !stopped.contains($0.id) }
    }

    /// One count for each item that was picked up. What came too late is always nothing, and the server checks that again.
    public func signature(_ sign: Signing, good: Bool, reason: String? = nil) -> Signature {
        let fine = Set(inTime(sign).map(\.id))
        var got: [String: Got] = [:]
        for item in carried {
            guard fine.contains(item.id) else { got[item.id] = Got(received: 0); continue }
            let count = good ? sign.counts[item.id] ?? item.most : 0
            if count == item.most { got[item.id] = Got(received: count); continue }
            guard let why = good ? sign.why[item.id] : reason ?? "other" else { return .missing("arrival.whyFirst") }
            got[item.id] = Got(received: count, reason: why)
        }
        if arrival == nil && sign.arrivedAt == nil { return .missing("arrival.whenFirst") }
        return .command(.receive(good, lines: got, arrivedAt: arrival == nil ? sign.arrivedAt : nil))
    }

    /// One step of five minutes on the time that somebody states, between the pickup and now. The first step is now, because nothing is proposed.
    public func stepArrival(_ was: String?, by steps: Int, now: Date) -> String {
        let first = handover?.at.flatMap { Formats.date($0) } ?? now
        let next = was.flatMap { Formats.date($0) }.map { $0.addingTimeInterval(Double(steps) * 300) } ?? now
        return Formats.iso(min(max(next, first), max(first, now)))
    }
}
