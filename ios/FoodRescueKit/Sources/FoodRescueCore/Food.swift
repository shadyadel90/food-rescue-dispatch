import Foundation

/// The kinds of food, in the order the web app shows them. Each food belongs to one.
public enum FoodKind: String, CaseIterable, Sendable {
    case dryBakery = "dry_bakery", prepared, produce, dairyEggs = "dairy_eggs", meatFish = "meat_fish", packaged, drinks, frozen, other
}

/// The lists of the rules. `ios/words.test.ts` compares every one of them with the server's own code, so they cannot drift apart.
public enum Food {
    public static let items: [(kind: FoodKind, codes: [String])] = [
        (.dryBakery, ["fino_roll", "flatbread", "loaf", "bread_roll", "bagel", "plain_croissant", "biscuit", "plain_pate", "scone"]),
        (.prepared, ["cream_cake", "filled_pastry", "cooked_meal", "sandwich", "cut_produce"]),
        (.produce, ["fruit", "vegetables"]),
        (.dairyEggs, ["milk", "dairy", "eggs"]),
        (.meatFish, ["raw_meat", "raw_poultry", "minced_meat", "raw_fish"]),
        (.packaged, ["packaged_food"]),
        (.drinks, ["drinks"]),
        (.frozen, ["frozen_food"]),
        (.other, ["other"]),
    ]
    public static let units = ["piece", "box", "bag", "tray", "kg"]
    public static let fillings = ["cream", "custard", "meat", "cheese", "egg", "other"]
    public static let keptAs = ["room", "chilled", "frozen", "hot"]
    public static let allergens = ["gluten_wheat", "milk", "egg", "sesame", "nuts", "peanut", "soy", "fish", "crustaceans", "molluscs", "celery", "mustard", "lupin", "sulphites"]
    public static let labels = ["use_by", "best_before", "unspecified"]
    /// Food that has to stay cold, frozen or hot, so somebody measures it.
    static let measured: Set<FoodKind> = [.prepared, .dairyEggs, .meatFish, .frozen, .other]
    /// Food that carries a date of its own.
    static let dated: Set<FoodKind> = [.prepared, .dairyEggs, .meatFish, .packaged, .drinks, .frozen]

    public static func kind(of code: String) -> FoodKind? { items.first { $0.codes.contains(code) }?.kind }
}

/// One thing that a person is asked about one item. A screen shows one of them at a time.
public enum Question: String, CaseIterable, Sendable {
    case item, amount, keptAs, temperature, minutesOut, made, fillings, date, allergens
    case packaged, needsChilling, packagingDamaged, leftUnattended, servedBefore, homeMade, spoilage
}

extension LineFacts {
    /// Bread, unless something in it has to stay cold. Then it is ready food.
    public var kind: FoodKind? {
        guard let kind = itemCode.flatMap(Food.kind(of:)) else { return nil }
        return kind == .dryBakery && (needsChilling == true || !(fillings ?? []).isEmpty) ? .prepared : kind
    }
    /// Bread keeps its two own questions even after an answer made it ready food, so a wrong tap can be taken back.
    private var isBread: Bool { itemCode.map { Food.kind(of: $0) == .dryBakery } ?? true }

    /// Everything that has to be known about this food, in the order it is asked. The screens ask for these and for nothing else.
    /// `isLabelUnread`: the reader saw a label and could not read it, so a person reads it from the packaging.
    /// `isLabelRead`: the reader copied a date, which is shown and not asked again.
    public func questions(isLabelUnread: Bool = false, isLabelRead: Bool = false) -> [Question] {
        let kind = kind, measured = kind.map(Food.measured.contains) ?? false
        var asked: [Question] = [.item, .amount]
        if measured { asked += [.keptAs, .temperature, .minutesOut] }
        if isBread || kind == .prepared { asked.append(.made) }
        if isBread { asked.append(.fillings) }
        if isLabelUnread || (!isLabelRead && keptAs != "hot" && (kind.map(Food.dated.contains) ?? false)) { asked.append(.date) }
        asked += [.allergens, .packaged]
        if isBread { asked.append(.needsChilling) }
        return asked + [.packagingDamaged, .leftUnattended, .servedBefore, .homeMade, .spoilage]
    }

    /// Has a person or the reader answered this? `saidNoDate`: somebody looked at the food and found no date on it.
    public func answers(_ question: Question, saidNoDate: Bool = false) -> Bool {
        switch question {
        case .item: return itemCode != nil
        case .amount: return quantity != nil && unit != nil
        case .keptAs: return keptAs != nil
        case .temperature: return tempC != nil && tempAt != nil
        case .minutesOut: return minutesOut != nil
        case .made: return bakedAt != nil
        case .fillings: return fillings != nil
        case .date: return saidNoDate || printedDate?.date != nil
        case .allergens: return allergens != nil || allergenCheckExhausted
        case .packaged: return packaged != nil
        case .needsChilling: return needsChilling != nil
        case .packagingDamaged: return packagingDamaged != nil
        case .leftUnattended: return leftUnattended != nil
        case .servedBefore: return servedBefore != nil
        case .homeMade: return homeMade != nil
        case .spoilage: return spoilage != nil
        }
    }

    /// The facts as they are sent when somebody states them. A look by a dispatcher belongs to the facts it was made on, so changed facts need a new one.
    public var unreviewed: LineFacts {
        var line = self
        line.qualityInspection = nil
        line.review = nil
        return line
    }

    /// A temperature as it was typed: either kind of digits, either kind of minus and point. Anything else is not a temperature.
    public static func temperature(_ text: String) -> Double? {
        let plain = Formats.western(text).trimmed
            .replacingOccurrences(of: "[\u{2212}\u{2013}]", with: "-", options: .regularExpression)
            .replacingOccurrences(of: "[,\u{066B}]", with: ".", options: .regularExpression)
        guard plain.range(of: #"^-?[0-9]{1,3}(\.[0-9]+)?$"#, options: .regularExpression) != nil else { return nil }
        return Double(plain)
    }
}

/// What a dispatcher has to look at before a food that no rule clears may go.
public struct Look: Sendable, Equatable, Identifiable {
    public let line: LineFacts
    /// The label's date asks for a look at the quality.
    public let isDate: Bool
    /// No official rule covers this food by itself.
    public let isFood: Bool
    public var id: String { line.lineId }
}

extension Offer {
    /// An earlier answer is asked again, because the server signs both with the name of whoever answers now.
    public var looks: [Look] {
        guard let results = ruleReport?.results else { return [] }
        func waits(_ line: LineFacts, _ test: (String) -> Bool) -> Bool { results.contains { $0.lineId == line.lineId && $0.outcome == .hold && test($0.reason) } }
        let all = lines.map { line in Look(line: line, isDate: waits(line) { $0 == "date_quality_check" }, isFood: waits(line) { $0.hasPrefix("review_") }) }
        guard all.contains(where: { $0.isDate || $0.isFood }) else { return [] }
        return all.map { Look(line: $0.line, isDate: $0.isDate || $0.line.qualityInspection != nil, isFood: $0.isFood || $0.line.review != nil) }.filter { $0.isDate || $0.isFood }
    }
    /// The facts with the dispatcher's answers on them, or nothing while a food has no answer. The server adds the name and the time.
    public func looked(_ answers: [String: Bool]) -> [LineFacts]? {
        let looks = looks
        guard !looks.isEmpty, looks.allSatisfy({ answers[$0.id] != nil }) else { return nil }
        return lines.map { line in
            var line = line.unreviewed
            guard let look = looks.first(where: { $0.id == line.lineId }), let ok = answers[line.lineId] else { return line }
            if look.isDate { line.qualityInspection = QualityInspection(ok: ok) }
            if look.isFood { line.review = QualityInspection(ok: ok) }
            return line
        }
    }
}
