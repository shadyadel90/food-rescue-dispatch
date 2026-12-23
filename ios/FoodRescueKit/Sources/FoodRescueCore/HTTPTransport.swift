import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Talks to apps/api. The outbox key also travels as `clientKey` inside an offer, and that is what the server checks.
public struct HTTPTransport: OfferTransport {
    private let baseURL: URL
    private let session: URLSession

    public init(baseURL: URL, session: URLSession = .shared) {
        self.baseURL = baseURL
        self.session = session
    }

    public func send(_ item: OutboxItem, token: String) async -> SendOutcome {
        var request = URLRequest(url: baseURL.appendingPathComponent(item.path))
        request.httpMethod = "POST"
        request.httpBody = item.body
        request.timeoutInterval = 20
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
        guard let (_, response) = try? await session.data(for: request), let http = response as? HTTPURLResponse else { return .tryLater }
        switch http.statusCode {
        case 200..<300: return .accepted
        case 401: return .unauthorized
        case 408, 429, 500...: return .tryLater
        default: return .refused(code: http.statusCode)
        }
    }
}

public struct OfferDraft: Codable, Sendable, Equatable {
    public struct Photo: Codable, Sendable, Equatable {
        public var photoId: String
        public var kind: String
        public var text: String?
        public var readable: Bool
        public var count: Int?
        public var suspectedSpoilage: [String]

        // The server refuses a missing field, so an empty one is written as null.
        public func encode(to encoder: any Encoder) throws {
            var c = encoder.container(keyedBy: CodingKeys.self)
            try c.encode(photoId, forKey: .photoId)
            try c.encode(kind, forKey: .kind)
            try c.encode(text, forKey: .text)
            try c.encode(readable, forKey: .readable)
            try c.encode(count, forKey: .count)
            try c.encode(suspectedSpoilage, forKey: .suspectedSpoilage)
        }
    }
    public var clientKey: String
    public var message: String
    public var photos: [Photo]

    public func outboxItem(at date: Date) throws -> OutboxItem {
        guard let id = UUID(uuidString: clientKey) else { throw CocoaError(.coderInvalidValue) }
        return OutboxItem(id: id, kind: .offer, path: "v1/offers", body: try JSONEncoder().encode(self), createdAt: date)
    }

    public init(clientKey: String = UUID().uuidString, message: String, photos: [Photo] = []) {
        self.clientKey = clientKey
        self.message = message
        self.photos = photos
    }
}

extension OutboxItem {
    /// What the baker wrote, to show while it waits.
    public var message: String? { (try? JSONDecoder().decode(OfferDraft.self, from: body))?.message }
}
