import Foundation
@testable import FoodRescueCore

/// What the real API answered to each role. `npm run ios:fixtures` writes the file, and a test in the repository keeps its shape current.
struct Fixture: Decodable, Sendable {
    let role: Role
    let me: Me
    let open: [Offer]
    let closed: [Offer]
    let one: Offer?
    let mine: [String]
    let colleague: [String]
    let totals: [DayTotal]?

    static func all() throws -> [Fixture] {
        guard let url = Bundle.module.url(forResource: "london", withExtension: "json", subdirectory: "Fixtures") else { throw CocoaError(.fileNoSuchFile) }
        return try JSONDecoder().decode([Fixture].self, from: Data(contentsOf: url))
    }
    static func of(_ role: Role) throws -> Fixture {
        guard let found = try all().first(where: { $0.role == role }) else { throw CocoaError(.fileNoSuchFile) }
        return found
    }
}

/// Answers by method and path, and remembers what was asked.
actor FakeWeb {
    struct Asked: Sendable {
        let line: String
        let query: String
        let body: Data?
        let token: String?
    }
    private var answers: [String: [(Int, Data)]] = [:]
    private(set) var asked: [Asked] = []
    private var isDown = false
    private var held: String?
    private var waiting: [CheckedContinuation<Void, Never>] = []

    func answer(_ line: String, _ status: Int = 200, _ body: some Encodable) throws { answers[line, default: []].append((status, try JSONEncoder().encode(body))) }
    func answer(_ line: String, _ status: Int, json: String) { answers[line, default: []].append((status, Data(json.utf8))) }
    func goDown(_ down: Bool) { isDown = down }

    /// Answers to this line wait until they are let go, like on a slow connection.
    func hold(_ line: String) { held = line }
    func letGo() {
        held = nil
        for one in waiting { one.resume() }
        waiting = []
    }
    /// The last answer for a line is given again and again.
    func send(_ request: URLRequest) async throws -> (Data, URLResponse) {
        if isDown { throw URLError(.notConnectedToInternet) }
        guard let url = request.url else { throw URLError(.badURL) }
        let line = "\(request.httpMethod ?? "GET") \(url.path)"
        asked.append(Asked(line: line, query: url.query ?? "", body: request.httpBody, token: request.value(forHTTPHeaderField: "Authorization")))
        if held == line { await withCheckedContinuation { waiting.append($0) } }
        guard var list = answers[line], let first = list.first else { return (Data(#"{"error":"not_found"}"#.utf8), Self.response(url, 404)) }
        if list.count > 1 { list.removeFirst(); answers[line] = list }
        return (first.1, Self.response(url, first.0))
    }
    private static func response(_ url: URL, _ status: Int) -> HTTPURLResponse {
        HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: ["x-trace-id": "abc"])!
    }
}

struct Page: Encodable {
    let offers: [Offer]
    var next: String?
    var now = "2026-12-23T14:00:00.000Z"
}
struct One: Encodable { let offer: Offer }

extension APIClient {
    static func fake(_ web: FakeWeb, _ session: any SessionStore) -> APIClient {
        APIClient(baseURL: URL(string: "https://api.invalid")!, session: session) { try await web.send($0) }
    }
}
