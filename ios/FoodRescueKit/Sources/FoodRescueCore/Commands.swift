import Foundation

/// Every step a person may take. There is no case for skipping a rule, because the server has no such command.
public enum Command: Sendable, Equatable {
    case confirmFacts([LineFacts])
    case resolveWarning(id: String, finding: String)
    case approve
    case accept
    case acceptPart([String: Int])
    case decline
    case claim
    case releaseClaim
    case reissueCode
    case handover(code: String, counts: [String: Int], spoiled: Bool, torn: Bool)
    case arrive(code: String)
    case reissueArrivalCode
    /// Without lines it means all of it, as the server still allows. The time is stated only when nobody typed the arrival code.
    case receive(Bool, lines: [String: Got]? = nil, arrivedAt: String? = nil)
    case closeUnconfirmed(String)
    case cancel
}

/// What the destination takes of one item, and why it is not all of it. The server refuses a reason that is null, so it is left out.
public struct Got: Encodable, Sendable, Equatable {
    public let received: Int
    public let reason: String?
    public init(received: Int, reason: String? = nil) {
        self.received = received
        self.reason = reason
    }
}

/// A command with the version of the facts that was on the screen. The server refuses a judgement about older facts.
public struct SeenCommand: Encodable, Sendable {
    public let command: Command
    public let seen: Int
    public init(_ command: Command, seen: Int) {
        self.command = command
        self.seen = seen
    }
    private enum Key: String, CodingKey { case seen }
    public func encode(to encoder: any Encoder) throws {
        try command.encode(to: encoder)
        var c = encoder.container(keyedBy: Key.self)
        try c.encode(seen, forKey: .seen)
    }
}

extension Command: Encodable {
    private enum Key: String, CodingKey { case type, lines, warningId, finding, answer, quantities, code, counts, spoilage, packagingDamaged, result, arrivedAt, reason }

    public func encode(to encoder: any Encoder) throws {
        var c = encoder.container(keyedBy: Key.self)
        switch self {
        case .confirmFacts(let lines):
            try c.encode("confirmFacts", forKey: .type)
            try c.encode(lines, forKey: .lines)
        case .resolveWarning(let id, let finding):
            try c.encode("resolveWarning", forKey: .type)
            try c.encode(id, forKey: .warningId)
            try c.encode(finding, forKey: .finding)
        case .approve: try c.encode("approve", forKey: .type)
        case .accept:
            try c.encode("charityRespond", forKey: .type)
            try c.encode("accept_all", forKey: .answer)
        case .acceptPart(let quantities):
            try c.encode("charityRespond", forKey: .type)
            try c.encode("accept_part", forKey: .answer)
            try c.encode(quantities, forKey: .quantities)
        case .decline:
            try c.encode("charityRespond", forKey: .type)
            try c.encode("decline", forKey: .answer)
        case .claim: try c.encode("claim", forKey: .type)
        case .releaseClaim: try c.encode("releaseClaim", forKey: .type)
        case .reissueCode: try c.encode("reissueCode", forKey: .type)
        case .handover(let code, let counts, let spoiled, let torn):
            try c.encode("handover", forKey: .type)
            try c.encode(code, forKey: .code)
            try c.encode(counts, forKey: .counts)
            try c.encode(spoiled ? ["damage"] : [String](), forKey: .spoilage)
            try c.encode(torn, forKey: .packagingDamaged)
        case .arrive(let code):
            try c.encode("arrive", forKey: .type)
            try c.encode(code, forKey: .code)
        case .reissueArrivalCode: try c.encode("reissueArrivalCode", forKey: .type)
        case .receive(let good, let lines, let arrivedAt):
            try c.encode("receive", forKey: .type)
            try c.encode(good ? "received" : "rejected", forKey: .result)
            try c.encodeIfPresent(lines, forKey: .lines)
            try c.encodeIfPresent(arrivedAt, forKey: .arrivedAt)
        case .closeUnconfirmed(let reason):
            try c.encode("closeUnconfirmed", forKey: .type)
            try c.encode(reason, forKey: .reason)
        case .cancel: try c.encode("cancel", forKey: .type)
        }
    }
}
