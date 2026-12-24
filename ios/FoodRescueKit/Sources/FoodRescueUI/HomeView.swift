#if os(iOS)
import FoodRescueCore
import SwiftUI

struct HomeView: View {
    let model: AppModel
    @State private var path: [Place] = []
    @State private var draft = ""

    enum Place: Hashable { case offer(String), closed, totals, people, password }

    var body: some View {
        let w = model.words
        NavigationStack(path: $path) {
            content(w)
                .navigationTitle(w("title.\(model.me?.role.rawValue ?? "donor")"))
                .toolbar { ToolbarItem(placement: .primaryAction) { menu(w) } }
                .navigationDestination(for: Place.self) { place in
                    switch place {
                    case .offer(let id): OfferView(model: model, id: id)
                    case .closed: ClosedView(model: model)
                    case .totals: TotalsView(model: model)
                    case .people: PeopleView(model: model)
                    case .password: PasswordView(model: model)
                    }
                }
        }
    }

    @ViewBuilder private func content(_ w: Words) -> some View {
        if model.loadFailed && !model.isLoaded {
            ContentUnavailableView {
                Text(w("failed"))
            } description: {
                Text(w("failedHint"))
                if let trace = model.trace { Text(verbatim: "\(w("trace")) \(trace.prefix(12))") }
            } actions: { Button(w("retry")) { Task { await model.start() } }.buttonStyle(.borderedProminent).accessibilityIdentifier("retry") }
        } else if !model.isLoaded {
            ProgressView(w("loading"))
        } else {
            List { sections(w) }
                .scrollContentBackground(.hidden)
                .background(Theme.background)
                .refreshable { await model.sync(); await model.refresh() }
        }
    }

    @ViewBuilder private func sections(_ w: Words) -> some View {
        let role = model.me?.role ?? .donor
        if model.isOffline {
            Section {
                Label(w("offline", model.seenAt.map(model.formats.time) ?? "") + (role == .donor && model.canWriteOffline ? " " + w("offlineNew") : ""), systemImage: "wifi.slash").font(.callout)
            }
        }
        if model.error != nil || model.note != nil { Section { Notice(model: model) } }
        if role == .donor { compose(w) }
        if !model.queue.isEmpty { waiting(w) }
        if role != .admin { group(w("groups.\(role.rawValue).mine"), model.mine, none: w("empty.\(role.rawValue)")) }
        group(w("groups.\(role.rawValue).others"), model.others, none: w("emptyOthers"))
        Section {
            NavigationLink(w("closed"), value: Place.closed).accessibilityIdentifier("closed")
            if role == .dispatcher || role == .admin { NavigationLink(w("totals"), value: Place.totals) }
            if role == .admin { NavigationLink(w("admin.tabs.people"), value: Place.people) }
        } footer: { Text("\(w("staged")) \(w("reader.\(model.me?.reader ?? "offline")"))").foregroundStyle(Theme.soft) }
    }

    private func compose(_ w: Words) -> some View {
        Section {
            TextField(w("askHint"), text: $draft, prompt: hint(w("askHint")), axis: .vertical).lineLimit(3...8).fieldSide(model.lang).accessibilityLabel(w("askLeft")).accessibilityIdentifier("message")
            Button(model.isBusy ? w("sending") : w("send")) {
                Task {
                    let result = await model.submit(draft)
                    if result.saved { draft = "" }
                    if let id = result.offer { path.append(.offer(id)) }
                }
            }
            .buttonStyle(MainButton())
            .accessibilityIdentifier("send")
            .disabled(model.isBusy || !model.canWriteOffline || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        } header: { Text(w("askLeft")).sectionTitle() } footer: { if !model.canWriteOffline { Text(w("noStore")).foregroundStyle(Theme.soft) } }
    }
    private func waiting(_ w: Words) -> some View {
        Section {
            ForEach(model.queue) { item in
                VStack(alignment: .leading, spacing: 4) {
                    Text(item.message ?? "").lineLimit(3)
                    if item.state == .needsAttention { Text(w("refused")).font(.footnote).foregroundStyle(Theme.hold) }
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("queued")
                .swipeActions {
                    if item.state == .needsAttention {
                        Button(w("remove"), role: .destructive) { Task { await model.removeFromQueue(item) } }
                        Button(w("changeFacts")) { draft = item.message ?? ""; Task { await model.removeFromQueue(item) } }
                    }
                }
            }
        } header: { Text(w("queued", model.formats.number(model.queue.count))).sectionTitle() }
    }
    private func group(_ title: String, _ offers: [Offer], none: String) -> some View {
        Section {
            if offers.isEmpty { Text(none).foregroundStyle(Theme.soft) }
            ForEach(offers) { offer in NavigationLink(value: Place.offer(offer.id)) { OfferRow(model: model, offer: offer) }.accessibilityIdentifier("offer.\(offer.id)") }
        } header: { Text(title).sectionTitle().fixedSize(horizontal: false, vertical: true) }
    }
    private func menu(_ w: Words) -> some View {
        Menu {
            LanguagePicker(model: model)
            Button(w("changePassword"), systemImage: "key") { path.append(.password) }
            Button(w("signOut"), systemImage: "rectangle.portrait.and.arrow.forward") { Task { await model.signOut() } }.accessibilityIdentifier("signOut")
        } label: { Image(systemName: "ellipsis.circle").accessibilityLabel(w("settings")) }
        .accessibilityIdentifier("settings")
    }
}

struct OfferRow: View {
    let model: AppModel
    let offer: Offer
    var body: some View {
        let w = model.words, f = model.formats
        VStack(alignment: .leading, spacing: 4) {
            if offer.shown.isEmpty { Text(w("notKnown")).fontWeight(.medium) }
            ForEach(offer.shown) { line in
                Text(f.item(line) + (line.quantity == nil ? "" : f.separator + f.amount(line, offer.handover?.counts?[line.lineId] ?? offer.charity?.quantities[line.lineId]))).fontWeight(.medium)
            }
            HStack {
                // A rule result has a colour only where the result is the news.
                if let decision = offer.ruleReport?.decision, [.inReview, .onHold, .blocked].contains(offer.status) {
                    Label(w("status.\(offer.status.rawValue)"), systemImage: Theme.symbol(decision)).foregroundStyle(Theme.color(decision))
                } else {
                    Text(offer.status == .claimed && offer.handover?.locked == true ? w("codeLocked") : w("status.\(offer.status.rawValue)")).foregroundStyle(Theme.soft)
                }
                Spacer()
                Text(f.at(offer.capturedAt, now: model.now)).foregroundStyle(Theme.soft).monospacedDigit()
            }
            .font(.subheadline)
        }
        .padding(.vertical, 2)
        .accessibilityElement(children: .combine)
    }
}

struct ClosedView: View {
    let model: AppModel
    var body: some View {
        let w = model.words
        List {
            if model.closedOffers.isEmpty { Text(w("emptyClosed")).foregroundStyle(Theme.soft) }
            ForEach(model.closedOffers) { offer in NavigationLink(value: HomeView.Place.offer(offer.id)) { OfferRow(model: model, offer: offer) }.accessibilityIdentifier("offer.\(offer.id)") }
            if model.hasOlder { Button(w("more")) { Task { await model.loadOlder() } } }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .navigationTitle(w("closed"))
    }
}

/// Five numbers a day read better as a short list than as a table on a phone.
struct TotalsView: View {
    let model: AppModel
    var body: some View {
        let w = model.words, f = model.formats, days = Dictionary(grouping: model.totals, by: \.day)
        List(days.keys.sorted(by: >), id: \.self) { day in
            let all = days[day] ?? [], sum = { (wanted: Set<Status>) in all.filter { wanted.contains($0.status) }.reduce(0) { $0 + $1.n } }
            Section(f.plainDate(day)) {
                LabeledContent(w("offers"), value: f.number(all.reduce(0) { $0 + $1.n }))
                LabeledContent(w("totalsReceived"), value: f.number(sum([.received])))
                LabeledContent(w("stopped"), value: f.number(sum([.blocked])))
                LabeledContent(w("turned"), value: f.number(sum([.declined, .rejected, .expired, .cancelled])))
                LabeledContent(w("open"), value: f.number(all.filter { !$0.status.isClosed }.reduce(0) { $0 + $1.n }))
            }
            .monospacedDigit()
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .navigationTitle(w("totals"))
    }
}
#endif
