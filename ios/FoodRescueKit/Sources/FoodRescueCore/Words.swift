import Foundation

public enum Lang: String, Sendable, CaseIterable, Codable {
    case ar, en
    public var isRightToLeft: Bool { self == .ar }
}

/// Every word on the screens, in both languages. The file is made from the words of the web app by `npm run ios:words`,
/// so a term is never translated twice. A test in this package and one in the repository check that no key is missing.
public struct Words: Sendable {
    public let lang: Lang
    private let table: [String: String]

    public static let all: [Lang: Words] = {
        guard let url = Bundle.module.url(forResource: "words", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let read = try? JSONDecoder().decode([String: [String: String]].self, from: data) else { return [:] }
        return Dictionary(uniqueKeysWithValues: Lang.allCases.map { ($0, Words(lang: $0, table: read[$0.rawValue] ?? [:])) })
    }()
    public static func of(_ lang: Lang) -> Words { all[lang] ?? Words(lang: lang, table: [:]) }

    public init(lang: Lang, table: [String: String]) {
        self.lang = lang
        self.table = table
    }
    public var keys: Set<String> { Set(table.keys) }
    public func has(_ key: String) -> Bool { table[key] != nil }

    /// `{1}` and `{2}` in a text are filled in order.
    public func callAsFunction(_ key: String, _ values: String...) -> String {
        var text = table[key] ?? key
        for (i, value) in values.enumerated() { text = text.replacingOccurrences(of: "{\(i + 1)}", with: value) }
        return text
    }
}

/// Numbers, times and amounts, by the language of the person and the clock of the city.
public struct Formats: Sendable {
    public let words: Words
    public let zone: TimeZone
    public let locale: Locale

    public init(words: Words, timeZone: String, country: String) {
        self.words = words
        zone = TimeZone(identifier: timeZone) ?? .gmt
        locale = Locale(identifier: words.lang == .ar ? "ar_EG" : country == "US" ? "en_US" : "en_GB")
    }

    public var separator: String { words.lang == .ar ? "، " : ", " }

    public func number(_ n: Int) -> String { n.formatted(.number.locale(locale).grouping(.never)) }
    /// A code is read digit by digit, so it keeps its zeros.
    public func digits(_ s: String) -> String {
        guard words.lang == .ar else { return s }
        return String(s.map { c in c.wholeNumberValue.flatMap { c.isASCII ? Character(UnicodeScalar(0x0660 + UInt32($0))!) : nil } ?? c })
    }
    /// What the server reads: western digits, whatever keyboard they came from.
    public static func western(_ s: String) -> String {
        String(s.map { c in c.wholeNumberValue.map { Character(String($0)) } ?? c })
    }

    public static func date(_ iso: String) -> Date? {
        (try? Date(iso, strategy: Date.ISO8601FormatStyle(includingFractionalSeconds: true))) ?? (try? Date(iso, strategy: .iso8601))
    }
    /// The server takes milliseconds and a Z.
    public static func iso(_ date: Date) -> String { date.formatted(Date.ISO8601FormatStyle(includingFractionalSeconds: true)) }

    private var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        return c
    }
    public func time(_ date: Date) -> String {
        var style = Date.FormatStyle(date: .omitted, time: .shortened, locale: locale)
        style.timeZone = zone
        return date.formatted(style)
    }
    public func day(_ date: Date, now: Date) -> String {
        if calendar.isDate(date, inSameDayAs: now) { return words("today") }
        if let before = calendar.date(byAdding: .day, value: -1, to: now), calendar.isDate(date, inSameDayAs: before) { return words("yesterday") }
        var style = Date.FormatStyle(date: .long, time: .omitted, locale: locale)
        style.timeZone = zone
        return date.formatted(style)
    }
    /// Names the day when it is not today, so a late clock is never taken for an early one.
    public func at(_ iso: String, now: Date) -> String {
        guard let date = Self.date(iso) else { return words("notKnown") }
        return calendar.isDate(date, inSameDayAs: now) ? time(date) : day(date, now: now) + separator + time(date)
    }
    public func dayAndTime(_ iso: String, now: Date) -> String {
        guard let date = Self.date(iso) else { return words("notKnown") }
        return day(date, now: now) + separator + time(date)
    }
    /// The date on a label has no clock and no time zone.
    public func plainDate(_ day: String) -> String {
        guard let date = Self.date(day + "T00:00:00Z") else { return day }
        var style = Date.FormatStyle(date: .long, time: .omitted, locale: locale)
        style.timeZone = .gmt
        return date.formatted(style)
    }

    public func item(_ line: LineFacts) -> String {
        guard let code = line.itemCode else { return words("notKnown") }
        let name = words("item.\(code)")
        guard let fillings = line.fillings, !fillings.isEmpty, code != "cream_cake" else { return name }
        return "\(name) (\(list(fillings, "filling").lowercased(with: locale)))"
    }
    /// "1 tray" and "2 trays". Arabic has its own plural from three to ten.
    public func amount(_ quantity: Int?, _ unit: String?) -> String {
        guard let quantity else { return words("noCount") }
        let form: String
        switch (words.lang, quantity) {
        case (.en, 1): form = "unitOne"
        case (.ar, 3...10): form = "unitFew"
        default: form = "unit"
        }
        return number(quantity) + (unit.map { " " + words("\(form).\($0)") } ?? "")
    }
    public func amount(_ line: LineFacts, _ quantity: Int? = nil) -> String { amount(quantity ?? line.quantity, line.unit) }
    public func list(_ codes: [String], _ kind: String) -> String { codes.map { words("\(kind).\($0)") }.formatted(.list(type: .and).locale(locale)) }
    public func fillings(_ line: LineFacts) -> String { line.fillings.map { $0.isEmpty ? words("plain") : list($0, "filling") } ?? words("notKnown") }
    public func allergens(_ line: LineFacts) -> String { line.allergens.map { $0.isEmpty ? words("no") : list($0, "allergen") } ?? words("notKnown") }
    public func printed(_ line: LineFacts) -> String {
        guard let label = line.printedDate else { return words("noLabel") }
        guard let date = label.date else { return words("unreadable") }
        return words("dates.\(label.kind)") + " " + plainDate(date)
    }
    public func distance(_ meters: Double) -> String {
        Measurement(value: meters, unit: UnitLength.meters).formatted(.measurement(width: .abbreviated, usage: .road).locale(locale))
    }
    /// The charity's closing time comes as "20:30" on the clock of its own city.
    public func clock(_ text: String?) -> String {
        guard let parts = text?.split(separator: ":").compactMap({ Int($0) }), parts.count == 2, let date = calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: Date()) else { return words("notKnown") }
        return time(date)
    }
}
