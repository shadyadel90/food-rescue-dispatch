#if os(iOS)
import FoodRescueCore
import SwiftUI

/// One question about one item. Alone on a screen it has a large title. In the full list it has a small one.
struct QuestionView: View {
    let model: AppModel
    let question: Question
    @Binding var line: LineFacts
    @Binding var saidNoDate: Bool
    let isLabelUnread: Bool
    var isAlone = true

    @State private var kind: FoodKind?
    @State private var typed = ""
    @State private var day: Int?
    @State private var minutes: Int?
    @State private var labelKind: String?
    @FocusState private var isTyping: Bool

    var body: some View {
        let w = model.words, f = model.formats
        VStack(alignment: .leading, spacing: isAlone ? 24 : 12) {
            if isAlone { Text(name(w)).title() } else { Text(name(w)).font(.part).fixedSize(horizontal: false, vertical: true) }
            answer(w, f)
        }
        .toolbar { ToolbarItemGroup(placement: .keyboard) { if isTyping { Spacer(); Button(w("done")) { isTyping = false } } } }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("question.\(question.rawValue)")
    }

    private func name(_ w: Words) -> String {
        switch question {
        case .item: w("field.itemCode")
        case .amount: w("field.quantity")
        case .keptAs: w("field.keptAs")
        case .temperature: w("field.tempC")
        case .minutesOut: w("field.minutesOut")
        case .made: w("bakedDay")
        case .fillings: w("field.fillings")
        case .date: isLabelUnread ? w("labelKind") : w("label")
        case .allergens: w("field.allergens")
        case .packaged: w("ask.packaged")
        case .needsChilling: w("ask.needsChilling")
        case .packagingDamaged: w("ask.packagingDamaged")
        case .leftUnattended: w("ask.leftUnattended")
        case .servedBefore: w("ask.servedBefore")
        case .homeMade: w("ask.homeMade")
        case .spoilage: w("ask.spoilage")
        }
    }

    @ViewBuilder private func answer(_ w: Words, _ f: Formats) -> some View {
        switch question {
        case .item: item(w)
        case .amount:
            VStack(spacing: 12) {
                number(w("field.quantity"), "quantity", start: line.quantity.map { f.digits(String($0)) }) { line.quantity = Int(Formats.western($0)) }
                Pick(w("field.unit"), shown: line.unit.map { w("unit.\($0)") } ?? w("field.unit")) { ForEach(Food.units, id: \.self) { unit in Button(w("unit.\(unit)")) { line.unit = unit }.accessibilityIdentifier("unit.\(unit)") } }
                    .accessibilityIdentifier("unit")
            }
        case .keptAs:
            Choices(options: Food.keptAs.map { .init(id: $0, text: w("keptAs.\($0)")) }, chosen: line.keptAs, columns: 2) { line.keptAs = $0 }
        case .temperature: temperature(w, f)
        case .minutesOut:
            number(w("field.minutesOut"), "minutesOut", start: line.minutesOut.map { f.digits(String($0)) }) { line.minutesOut = Int(Formats.western($0)) }
            Text(w("outHint")).font(.note).foregroundStyle(Theme.soft)
        case .made: made(w, f)
        case .fillings:
            Pick(w("field.fillings"), shown: line.fillings.map { $0.isEmpty ? w("plain") : f.fillings(line) } ?? w("notKnown")) {
                Button(w("plain")) { line.fillings = [] }
                ForEach(Food.fillings, id: \.self) { code in Button(w("filling.\(code)")) { line.fillings = [code] } }
            }
            .accessibilityIdentifier("fillings")
        case .date: date(w, f)
        case .allergens: allergens(w)
        case .packaged: yesNo(w, $line.packaged)
        case .needsChilling: yesNo(w, $line.needsChilling)
        case .packagingDamaged: yesNo(w, $line.packagingDamaged)
        case .leftUnattended: yesNo(w, $line.leftUnattended)
        case .servedBefore: yesNo(w, $line.servedBefore)
        case .homeMade: yesNo(w, $line.homeMade)
        case .spoilage: yesNo(w, Binding(get: { line.spoilage.map { !$0.isEmpty } }, set: { line.spoilage = $0.map { $0 ? ["damage"] : [] } }))
        }
    }
    private func yesNo(_ w: Words, _ value: Binding<Bool?>) -> some View { YesNo(w: w, question: nil, value: value, id: "ask.\(question.rawValue)") }

    /// Two taps: the kind of food, then the food. A kind with one food in it needs only the first.
    @ViewBuilder private func item(_ w: Words) -> some View {
        let shown = kind ?? line.itemCode.flatMap(Food.kind(of:))
        Choices(options: FoodKind.allCases.map { .init(id: $0.rawValue, text: w("kind.\($0.rawValue)")) }, chosen: shown?.rawValue, columns: 2) { id in
            kind = FoodKind(rawValue: id)
            let codes = Food.items.first { $0.kind == kind }?.codes ?? []
            line.itemCode = codes.count == 1 ? codes[0] : line.itemCode.flatMap { codes.contains($0) ? $0 : nil }
        }
        if let codes = Food.items.first(where: { $0.kind == shown })?.codes, codes.count > 1 {
            Pick(w("field.itemCode"), shown: line.itemCode.map { w("item.\($0)") } ?? w("notKnown")) { ForEach(codes, id: \.self) { code in Button(w("item.\(code)")) { line.itemCode = code }.accessibilityIdentifier("item.\(code)") } }
                .accessibilityIdentifier("item")
        }
    }

    /// A person reads a thermometer and types what it says. Nothing is ever filled in here for them.
    @ViewBuilder private func temperature(_ w: Words, _ f: Formats) -> some View {
        VStack(spacing: 12) {
            HStack(spacing: 12) {
                TextField(w("field.tempC"), text: $typed, prompt: hint(w("notKnown")))
                    .keyboardType(.numbersAndPunctuation).focused($isTyping).monospacedDigit().fieldSide(model.lang)
                    .accessibilityLabel(w("field.tempC")).accessibilityIdentifier("tempC")
                    .onChange(of: typed) { _, new in line.tempC = LineFacts.temperature(new) }
                Text(w("celsius")).foregroundStyle(Theme.soft).accessibilityHidden(true)
            }
            .box()
            Pick(w("field.tempAt"), shown: line.tempAt.map { f.dayAndTime($0, now: model.now) } ?? w("readWhen")) {
                ForEach([0, 15, 30, 60, 120, 240], id: \.self) { ago in
                    Button(f.ago(minutes: ago)) { line.tempAt = Formats.iso(model.now.addingTimeInterval(Double(-ago) * 60)) }.accessibilityIdentifier("ago.\(ago)")
                }
            }
            .accessibilityIdentifier("tempAt")
        }
        .onAppear { typed = line.tempC.map(f.temperature) ?? "" }
    }
    private func number(_ name: String, _ id: String, start: String?, _ set: @escaping (String) -> Void) -> some View {
        TextField(name, text: $typed, prompt: hint(model.words("notKnown")))
            .keyboardType(.numberPad).focused($isTyping).monospacedDigit().fieldSide(model.lang)
            .accessibilityLabel(name).accessibilityIdentifier(id)
            .box()
            .onAppear { typed = start ?? "" }
            .onChange(of: typed) { _, new in set(new) }
    }

    /// The day and the time are two answers. Until both are given, the time it was made stays unknown.
    /// The hours run back from now, because food is mostly offered soon after it was made. An hour that has not come yet is not there.
    @ViewBuilder private func made(_ w: Words, _ f: Formats) -> some View {
        let latest = day == 0 ? f.place(model.now, now: model.now).minutes / 30 : 47
        VStack(spacing: 12) {
            Choices(options: [.init(id: "0", text: w("today")), .init(id: "1", text: w("yesterday"))], chosen: day.map(String.init), columns: 2) {
                day = Int($0)
                if day == 0, let at = minutes, at > f.place(model.now, now: model.now).minutes { minutes = nil }
                put(f)
            }
            Pick(w("bakedTime"), shown: minutes.flatMap { clock($0, f) } ?? w("notKnown")) {
                ForEach((0...latest).reversed(), id: \.self) { half in Button(clock(half * 30, f) ?? "") { minutes = half * 30; put(f) }.accessibilityIdentifier("half.\(half)") }
            }
            .accessibilityIdentifier("bakedTime")
        }
        .onAppear {
            guard let at = line.bakedAt.flatMap(Formats.date) else { return }
            (day, minutes) = f.place(at, now: model.now)
        }
    }
    private func clock(_ minutes: Int, _ f: Formats) -> String? { f.moment(daysAgo: 0, halfHour: minutes / 30, now: model.now).map { f.time($0.addingTimeInterval(Double(minutes % 30) * 60)) } }
    private func put(_ f: Formats) {
        guard let day, let minutes, let at = f.moment(daysAgo: day, halfHour: minutes / 30, now: model.now) else { line.bakedAt = nil; return }
        line.bakedAt = Formats.iso(at.addingTimeInterval(Double(minutes % 30) * 60))
    }

    /// "No date" is an answer too, and sends the food to a look by the dispatcher. A label that nobody could read stays unread until somebody reads it.
    @ViewBuilder private func date(_ w: Words, _ f: Formats) -> some View {
        let none = saidNoDate ? "none" : nil, chosen = none ?? labelKind ?? line.printedDate.flatMap { $0.date == nil ? nil : $0.kind }
        VStack(spacing: 12) {
            Pick(w("label"), shown: chosen.map { $0 == "none" ? w("noLabel") : w("dates.\($0)") } ?? (isLabelUnread ? w("unreadable") : w("notKnown"))) {
                if !isLabelUnread { Button(w("noLabel")) { labelKind = nil; line.printedDate = nil; saidNoDate = true }.accessibilityIdentifier("label.none") }
                ForEach(Food.labels, id: \.self) { code in
                    Button(w("dates.\(code)")) { saidNoDate = false; labelKind = code; if let day = line.printedDate?.date { line.printedDate = PrintedDate(kind: code, date: day) } }.accessibilityIdentifier("label.\(code)")
                }
            }
            .accessibilityIdentifier("label")
            if let kind = chosen, kind != "none" {
                if let text = line.printedDate?.date, let day = Formats.date(text + "T12:00:00Z") {
                    DatePicker(w("labelDay"), selection: Binding(get: { day }, set: { line.printedDate = PrintedDate(kind: kind, date: f.labelDay($0)) }), displayedComponents: .date)
                        .environment(\.timeZone, f.zone).box()
                } else {
                    // The day is not known until somebody reads it off the label, so no day is shown as if it were.
                    Button(w("labelDay")) { line.printedDate = PrintedDate(kind: kind, date: f.labelDay(model.now)) }.buttonStyle(ChoiceButton(isChosen: false)).accessibilityIdentifier("labelDay")
                }
            }
        }
    }

    private func allergens(_ w: Words) -> some View {
        let isBread = line.itemCode.map { Food.kind(of: $0) == .dryBakery } ?? true
        var rows = Food.allergens.map { (id: $0, text: w("allergen.\($0)"), isOn: line.allergens?.contains($0) == true) }
        rows.append((id: "unknown", text: w("dontKnow"), isOn: line.allergenCheckExhausted))
        // Bread always has wheat in it, so "none of these" would be a wrong answer for it.
        if !isBread { rows.append((id: "free", text: w("noneOfThese"), isOn: line.allergens?.isEmpty == true)) }
        return Card {
            ForEach(Array(rows.enumerated()), id: \.element.id) { i, row in
                if i > 0 { Rule() }
                Button { tick(row.id) } label: {
                    HStack(spacing: 12) {
                        Text(row.text).font(.row).multilineTextAlignment(.leading)
                        Spacer(minLength: 0)
                        Image(systemName: "checkmark").font(.system(size: 13, weight: .semibold)).foregroundStyle(row.isOn ? Theme.onAction : .clear)
                            .frame(width: 24, height: 24).background(row.isOn ? Theme.action : Theme.sink, in: .rect(cornerRadius: Theme.small)).accessibilityHidden(true)
                    }
                    .padding(.horizontal, 20).padding(.vertical, 8).frame(minHeight: 48).contentShape(.rect)
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(row.isOn ? .isSelected : [])
                .accessibilityIdentifier("allergen.\(row.id)")
            }
        }
    }
    private func tick(_ id: String) {
        switch id {
        case "unknown":
            line.allergenCheckExhausted.toggle()
            if line.allergenCheckExhausted { line.allergens = nil }
        case "free":
            line.allergens = line.allergens?.isEmpty == true ? nil : []
            line.allergenCheckExhausted = false
        default:
            var has = line.allergens ?? []
            if has.contains(id) { has.removeAll { $0 == id } } else { has.append(id) }
            line.allergens = has.isEmpty ? nil : has
            line.allergenCheckExhausted = false
        }
    }
}

/// Every question about one item under each other, for someone who corrects facts or wants to see them all.
struct FactsForm: View {
    let model: AppModel
    @Binding var line: LineFacts
    @Binding var saidNoDate: Bool
    let title: String?
    let isLabelUnread: Bool
    let isLabelRead: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 32) {
            if let title { Text(title).title() }
            if isLabelRead { Facts(rows: [(model.words("label"), model.formats.printed(line))]) }
            ForEach(line.questions(isLabelUnread: isLabelUnread, isLabelRead: isLabelRead), id: \.self) { question in
                QuestionView(model: model, question: question, line: $line, saidNoDate: $saidNoDate, isLabelUnread: isLabelUnread, isAlone: false)
            }
        }
    }
}
#endif
