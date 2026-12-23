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
        case .pickedUp: return me.role == .charity ? .receive : .wait("travelling")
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
        case .dispatcher: return status == .inReview || status == .onHold || (status == .claimed && handover?.locked == true)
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
