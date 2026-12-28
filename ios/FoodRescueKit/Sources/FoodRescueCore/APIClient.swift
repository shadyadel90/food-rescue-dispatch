import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// `code` is the server's own word for what went wrong. "offline" means that no answer came at all.
public struct APIError: Error, Sendable, Equatable {
    public let code: String
    public let status: Int
    public let trace: String?
    public let offer: Offer?
    public init(code: String, status: Int = 0, trace: String? = nil, offer: Offer? = nil) {
        self.code = code
        self.status = status
        self.trace = trace
        self.offer = offer
    }
    public var isOffline: Bool { code == "offline" }
    public var endsSession: Bool { status == 401 }
}

/// Where the token is kept between launches. `FoodRescueStore` uses the Keychain, and tests use memory.
public protocol SessionStore: Sendable {
    func token() async -> String?
    func save(_ token: String?) async
}
public actor MemorySessionStore: SessionStore {
    private var kept: String?
    public init(_ token: String? = nil) { kept = token }
    public func token() -> String? { kept }
    public func save(_ token: String?) { kept = token }
}

public struct APIClient: Sendable {
    public typealias Send = @Sendable (URLRequest) async throws -> (Data, URLResponse)
    public struct Page: Decodable, Sendable {
        public let offers: [Offer]
        public let next: String?
        public let now: String
    }
    private let baseURL: URL
    private let session: any SessionStore
    private let send: Send

    public init(baseURL: URL, session: any SessionStore, send: @escaping Send = { try await URLSession.shared.data(for: $0) }) {
        self.baseURL = baseURL
        self.session = session
        self.send = send
    }

    private struct Nothing: Decodable {}
    private struct Refusal: Decodable {
        let error: String?
        let offer: Offer?
    }

    private func call<T: Decodable>(_ method: String, _ path: String, query: [String: String] = [:], body: (any Encodable & Sendable)? = nil, token: String? = nil, as type: T.Type = T.self) async throws -> T {
        var parts = URLComponents(url: baseURL.appendingPathComponent(path), resolvingAgainstBaseURL: false)
        if !query.isEmpty { parts?.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) } }
        guard let url = parts?.url else { throw APIError(code: "other") }
        var request = URLRequest(url: url, timeoutInterval: 30)
        request.httpMethod = method
        if let body {
            request.httpBody = try JSONEncoder().encode(body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        var held = token
        if held == nil { held = await session.token() }
        if let held { request.setValue("Bearer \(held)", forHTTPHeaderField: "Authorization") }
        guard let (data, response) = try? await send(request), let http = response as? HTTPURLResponse else { throw APIError(code: "offline") }
        guard (200..<300).contains(http.statusCode) else {
            let refusal = try? JSONDecoder().decode(Refusal.self, from: data)
            throw APIError(code: refusal?.error ?? "other", status: http.statusCode, trace: http.value(forHTTPHeaderField: "x-trace-id"), offer: refusal?.offer)
        }
        do { return try JSONDecoder().decode(T.self, from: data) } catch { throw APIError(code: "other", status: http.statusCode, trace: http.value(forHTTPHeaderField: "x-trace-id")) }
    }

    public func signIn(branch: String, login: String, password: String) async throws {
        struct Answer: Decodable { let token: String }
        let answer: Answer = try await call("POST", "v1/sessions", body: ["branch": branch, "login": login, "password": password])
        await session.save(answer.token)
    }
    /// Tells the server that this session is over. Nobody waits for the answer, so signing out works without a signal.
    public func endSession() async {
        guard let token = await session.token() else { return }
        Task { _ = try? await call("DELETE", "v1/sessions", token: token, as: Nothing.self) }
    }
    public func signOut() async { await session.save(nil) }

    public func me() async throws -> Me { try await call("GET", "v1/me") }
    public func changePassword(old: String, fresh: String) async throws {
        let _: Nothing = try await call("POST", "v1/me/password", body: ["old": old, "fresh": fresh])
    }

    public func offers(closed: Bool = false, before: String? = nil) async throws -> Page {
        var query = ["state": closed ? "closed" : "open"]
        query["before"] = before
        return try await call("GET", "v1/offers", query: query)
    }
    private struct One: Decodable { let offer: Offer }
    public func offer(_ id: String, _ lang: Lang) async throws -> Offer { try await (call("GET", "v1/offers/\(id)", query: ["lang": lang.rawValue]) as One).offer }
    public func run(_ command: Command, on id: String, seen: Int, _ lang: Lang) async throws -> Offer {
        try await (call("POST", "v1/offers/\(id)/commands", query: ["lang": lang.rawValue], body: SeenCommand(command, seen: seen)) as One).offer
    }
    public func handoverCode(_ id: String) async throws -> String {
        struct Answer: Decodable { let code: String }
        return try await (call("GET", "v1/offers/\(id)/handover-code") as Answer).code
    }
    public func totals(days: Int = 14) async throws -> [DayTotal] {
        struct Answer: Decodable { let totals: [DayTotal] }
        return try await (call("GET", "v1/totals", query: ["days": String(days)]) as Answer).totals
    }

    // What an admin manages. Anyone else is refused by the server.
    public func people() async throws -> [Account] {
        struct Answer: Decodable { let people: [Account] }
        return try await (call("GET", "v1/admin/people") as Answer).people
    }
    public func branches() async throws -> [Branch] {
        struct Answer: Decodable { let branches: [Branch] }
        return try await (call("GET", "v1/admin/branches") as Answer).branches
    }
    /// The answer holds a password that is shown once.
    public func addPerson(name: String, login: String, role: Role, branch: String) async throws -> String {
        struct Answer: Decodable { let password: String }
        return try await (call("POST", "v1/admin/people", body: ["name": name, "login": login, "role": role.rawValue, "branch": branch]) as Answer).password
    }
    public func newPassword(for id: String) async throws -> String {
        struct Answer: Decodable { let password: String }
        return try await (call("POST", "v1/admin/people/\(id)/password") as Answer).password
    }
    public func setClosed(_ closed: Bool, person id: String) async throws {
        let _: Nothing = try await call("PATCH", "v1/admin/people/\(id)", body: ["closed": closed])
    }
}
