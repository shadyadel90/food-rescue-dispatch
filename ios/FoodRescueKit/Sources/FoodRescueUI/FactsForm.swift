#if os(iOS)
import FoodRescueCore
import SwiftUI

/// The facts of one item. Everything starts as "not known" unless the reader found it or a person said it.
struct FactsForm: View {
    let model: AppModel
    @Binding var line: LineFacts
    let title: String?
    let isLabelUnread: Bool

    static let items = ["fino_roll", "flatbread", "loaf", "bread_roll", "bagel", "plain_croissant", "biscuit", "plain_pate", "scone", "cream_cake", "filled_pastry", "cooked_meal", "sandwich", "cut_produce", "fruit", "vegetables", "milk", "dairy", "eggs", "raw_meat", "raw_poultry", "minced_meat", "raw_fish", "packaged_food", "drinks", "frozen_food", "other"]
    static let units = ["piece", "box", "bag", "tray", "kg"]
    static let fillings = ["cream", "custard", "meat", "cheese", "egg", "other"]
    static let allergens = ["gluten_wheat", "milk", "egg", "sesame", "nuts", "peanut", "soy", "fish", "crustaceans", "molluscs", "celery", "mustard", "lupin", "sulphites"]
    static let labels = ["use_by", "best_before", "unspecified"]

    var body: some View {
        let w = model.words, f = model.formats
        VStack(alignment: .leading, spacing: 16) {
            if let title { Text(title).font(.headline) }
            choice(w("field.itemCode"), Self.items, "item", $line.itemCode)
            VStack(alignment: .leading, spacing: 4) {
                Text(w("field.quantity")).font(.footnote).foregroundStyle(Theme.soft)
                HStack {
                    TextField(w("notKnown"), text: Binding(get: { line.quantity.map(f.number) ?? "" }, set: { line.quantity = Int(Formats.western($0)) }), prompt: hint(w("notKnown")), axis: .vertical)
                        .lineLimit(1...3) // grows with the text size rather than cutting the number off
                        .keyboardType(.numberPad).fieldSide(model.lang).accessibilityLabel(w("field.quantity"))
                    Picker(w("field.unit"), selection: $line.unit) {
                        Text(w("notKnown")).tag(String?.none)
                        ForEach(Self.units, id: \.self) { Text(w("unit.\($0)")).tag(String?.some($0)) }
                    }
                }
            }
            baked(w, f)
            choice(w("field.fillings"), ["plain"] + Self.fillings, "filling", Binding(get: { line.fillings.map { $0.first ?? "plain" } }, set: { line.fillings = $0.map { $0 == "plain" ? [] : [$0] } }))
            if isLabelUnread { label(w, f) } else { Fact(name: w("label"), value: f.printed(line)) }
            allergens(w)
            YesNo(w: w, question: w("ask.packaged"), value: $line.packaged, id: "ask.packaged")
            YesNo(w: w, question: w("ask.needsChilling"), value: $line.needsChilling, id: "ask.needsChilling")
            YesNo(w: w, question: w("ask.packagingDamaged"), value: $line.packagingDamaged, id: "ask.packagingDamaged")
            YesNo(w: w, question: w("ask.leftUnattended"), value: $line.leftUnattended, id: "ask.leftUnattended")
            YesNo(w: w, question: w("ask.servedBefore"), value: $line.servedBefore, id: "ask.servedBefore")
            YesNo(w: w, question: w("ask.homeMade"), value: $line.homeMade, id: "ask.homeMade")
            YesNo(w: w, question: w("ask.spoilage"), value: Binding(get: { line.spoilage.map { !$0.isEmpty } }, set: { line.spoilage = $0.map { $0 ? ["damage"] : [] } }), id: "ask.spoilage")
        }
        .padding()
        .background(Theme.paper, in: .rect(cornerRadius: 12))
    }

    private func choice(_ name: String, _ codes: [String], _ kind: String, _ value: Binding<String?>) -> some View {
        let w = model.words
        return LabeledContent(name) {
            Picker(name, selection: value) {
                Text(w("notKnown")).tag(String?.none)
                ForEach(codes, id: \.self) { Text($0 == "plain" ? w("plain") : w("\(kind).\($0)")).tag(String?.some($0)) }
            }
            .labelsHidden()
        }
    }
    /// Unknown until someone sets it. The picker then shows the clock of the city, not of the phone.
    @ViewBuilder private func baked(_ w: Words, _ f: Formats) -> some View {
        if let at = line.bakedAt.flatMap(Formats.date) {
            DatePicker(w("baked"), selection: Binding(get: { at }, set: { line.bakedAt = Formats.iso($0) }), in: ...model.now)
                .environment(\.timeZone, f.zone)
        } else {
            LabeledContent(w("baked")) { Button(w("notKnown")) { line.bakedAt = Formats.iso(model.now) } }
        }
    }
    @ViewBuilder private func label(_ w: Words, _ f: Formats) -> some View {
        choice(w("labelKind"), Self.labels, "dates", Binding(
            get: { line.printedDate.flatMap { $0.date == nil ? nil : $0.kind } },
            set: { kind in line.printedDate = kind.map { PrintedDate(kind: $0, date: line.printedDate?.date ?? day(model.now, f)) } ?? PrintedDate(kind: "unreadable", date: nil) }))
        if let text = line.printedDate?.date, let date = Formats.date(text + "T12:00:00Z") {
            DatePicker(w("labelDay"), selection: Binding(get: { date }, set: { line.printedDate?.date = day($0, f) }), displayedComponents: .date)
                .environment(\.timeZone, f.zone)
        }
    }
    private func day(_ date: Date, _ f: Formats) -> String {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = f.zone
        let p = c.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", locale: Locale(identifier: "en_US_POSIX"), p.year ?? 0, p.month ?? 0, p.day ?? 0)
    }
    private func allergens(_ w: Words) -> some View {
        DisclosureGroup {
            ForEach(Self.allergens, id: \.self) { code in
                Toggle(w("allergen.\(code)"), isOn: Binding(get: { line.allergens?.contains(code) == true }, set: { on in
                    var has = line.allergens ?? []
                    if on { has.append(code) } else { has.removeAll { $0 == code } }
                    line.allergens = has.isEmpty ? nil : has
                    line.allergenCheckExhausted = false
                }))
                .accessibilityIdentifier("allergen.\(code)")
            }
            Toggle(w("dontKnow"), isOn: Binding(get: { line.allergenCheckExhausted }, set: { line.allergenCheckExhausted = $0; if $0 { line.allergens = nil } }))
        } label: {
            // On the label only: on the whole group it would hide the names of the switches inside.
            Text(verbatim: "\(w("field.allergens")): \(model.formats.allergens(line))").accessibilityIdentifier("allergens")
        }
    }
}
#endif
