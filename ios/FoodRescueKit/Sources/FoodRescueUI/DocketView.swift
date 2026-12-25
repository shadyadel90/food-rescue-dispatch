#if os(iOS)
import FoodRescueCore
import SwiftUI

/// The one paper record of the run. Pencil is a proposal, ink is a person's word, the stamp is the rules.
struct DocketView: View {
    let model: AppModel
    let offer: Offer
    /// The facts as they are being typed. They stay in pencil until somebody confirms them.
    let form: [LineFacts]?

    private static let signs = [("confirmed", "facts_confirmed"), ("approved", "dispatch_approved"), ("accepted", "charity_accepted"), ("claimed", "run_claimed"), ("handed", "pickup_confirmed"), ("received", "receipt_confirmed")]

    var body: some View {
        let w = model.words, f = model.formats, inked = form == nil && offer.confirmedBy != nil, lines = form ?? offer.shown
        VStack(alignment: .leading, spacing: 14) {
            Text(w("docket.title")).font(.headline)
            Fact(name: w("docket.from"), value: model.donor(offer))
            Fact(name: w("docket.to"), value: model.receiver(offer))
            Divider()
            if lines.isEmpty { Text(w("docket.empty")).foregroundStyle(Theme.soft) }
            ForEach(lines) { line in
                VStack(alignment: .leading, spacing: 8) {
                    row(w("docket.items"), line.itemCode == nil && line.quantity == nil ? w("notKnown") : f.item(line) + f.separator + f.amount(line), inked)
                    row(w("docket.baked"), line.bakedAt.map { f.dayAndTime($0, now: model.now) } ?? w("notKnown"), inked)
                    row(w("docket.date"), f.printed(line), inked)
                    row(w("docket.allergens"), f.allergens(line), inked)
                    if inked, let taken = offer.charity?.quantities[line.lineId] {
                        row(offer.handover?.counts == nil ? w("docket.accepted") : w("docket.carried"), f.amount(line, offer.handover?.counts?[line.lineId] ?? taken), true)
                    }
                }
            }
            Divider()
            ForEach(Self.signs, id: \.0) { sign in
                let (key, type) = sign
                HStack {
                    Text(w("docket.sign.\(key)")).foregroundStyle(Theme.soft)
                    Spacer()
                    if let event = offer.events.last(where: { $0.type == type }), !(type == "dispatch_approved" && offer.approval == nil), let date = Formats.date(event.at) {
                        Text(w("who.\(event.actor.role?.rawValue ?? event.actor.kind)") + f.separator + f.time(date))
                    }
                }
                .font(.subheadline)
                .accessibilityElement(children: .combine)
            }
            if inked, let decision = offer.ruleReport?.decision {
                Label(w("decision.\(decision.rawValue)"), systemImage: Theme.symbol(decision))
                    .font(.title3.weight(.bold)).foregroundStyle(Theme.color(decision))
                    .padding(.horizontal, 14).padding(.vertical, 8)
                    .overlay(RoundedRectangle(cornerRadius: 6).strokeBorder(Theme.color(decision), lineWidth: 2))
                    .rotationEffect(.degrees(-4))
                    .frame(maxWidth: .infinity, alignment: .trailing)
            }
        }
        .padding(18)
        .background(Theme.paper, in: .rect(cornerRadius: 4))
    }
    private func row(_ name: String, _ value: String, _ inked: Bool) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(name).font(.footnote.weight(.semibold)).foregroundStyle(Theme.soft)
            Text(value).fontWeight(inked ? .medium : .regular).foregroundStyle(inked ? Theme.ink : Theme.soft)
        }
        .accessibilityElement(children: .combine)
        .accessibilityHint(model.words(inked ? "legend.ink" : "legend.pencil"))
    }
}
#endif
