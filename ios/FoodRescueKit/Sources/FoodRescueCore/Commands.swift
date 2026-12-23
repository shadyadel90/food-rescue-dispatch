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
    case receive(Bool)
    case cancel
}

extension Command: Encodable {
    private enum Key: String, CodingKey { case type, lines, warningId, finding, answer, quantities, code, counts, spoilage, packagingDamaged, result }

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
        case .receive(let good):
            try c.encode("receive", forKey: .type)
            try c.encode(good ? "received" : "rejected", forKey: .result)
        case .cancel: try c.encode("cancel", forKey: .type)
        }
    }
}
