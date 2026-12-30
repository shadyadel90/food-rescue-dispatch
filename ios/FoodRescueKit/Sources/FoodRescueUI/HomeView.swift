#if os(iOS)
import FoodRescueCore
import SwiftUI

enum Place: Hashable { case offer(String), closed, totals, people, password, notes }

/// Three places at the bottom: the offers, the one other thing this person does, and the settings.
struct HomeView: View {
    let model: AppModel
    @State private var tab = Tab.home
    enum Tab: Hashable { case home, middle, settings }

    var body: some View {
        let w = model.words, role = model.me?.role ?? .donor
        TabView(selection: $tab) {
            Stack(model: model) { path in OffersView(model: model, path: path) }
                .tabItem { Label(w("tab.home"), systemImage: "house") }.tag(Tab.home)
            Stack(model: model) { path in middle(role, path) }
                .tabItem { Label(name(role, w), systemImage: symbol(role)) }.tag(Tab.middle)
            Stack(model: model) { _ in SettingsView(model: model) }
                .tabItem { Label(w("settings"), systemImage: "gearshape") }.tag(Tab.settings)
        }
        .onChange(of: tab) { model.error = nil; model.note = nil }
    }
    @ViewBuilder private func middle(_ role: Role, _ path: Binding<[Place]>) -> some View {
        switch role {
        case .donor: GiveView(model: model, path: path)
        case .dispatcher: TotalsView(model: model, isRoot: true)
        case .charity, .volunteer: ClosedView(model: model, isRoot: true)
        case .admin: PeopleView(model: model, isRoot: true)
        }
    }
    private func name(_ role: Role, _ w: Words) -> String {
        switch role {
        case .donor: w("tab.give")
        case .dispatcher: w("numbers")
        case .charity, .volunteer: w("closed")
        case .admin: w("people")
        }
    }
    private func symbol(_ role: Role) -> String {
        switch role {
        case .donor: "basket"
        case .dispatcher: "chart.bar"
        case .charity, .volunteer: "archivebox"
        case .admin: "person.2"
        }
    }
}
/// One stack of screens. Every place at the bottom can open the same ones.
private struct Stack<First: View>: View {
    let model: AppModel
    @ViewBuilder let first: (Binding<[Place]>) -> First
    @State private var path: [Place] = []
    var body: some View {
        NavigationStack(path: $path) {
            first($path)
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: Place.self) { place in
                    Group {
                        switch place {
                        case .offer(let id): OfferView(model: model, id: id)
                        case .closed: ClosedView(model: model)
                        case .totals: TotalsView(model: model)
                        case .people: PeopleView(model: model)
                        case .password: PasswordView(model: model)
                        case .notes: NotesView(model: model)
                        }
                    }
                    .toolbar(.hidden, for: .tabBar)
                }
        }
    }
}

struct OffersView: View {
    let model: AppModel
    @Binding var path: [Place]

    var body: some View {
        let w = model.words, role = model.me?.role ?? .donor
        if model.loadFailed && !model.isLoaded {
            Screen {
                Middle(sign: .symbol("wifi.slash", isProblem: true), title: w("failed"), text: w("failedHint"))
                if let trace = model.trace { Text(verbatim: "\(w("trace")) \(trace.prefix(12))").font(.note).foregroundStyle(Theme.soft) }
            } foot: { Button(w("retry")) { Task { await model.start() } }.buttonStyle(MainButton()).accessibilityIdentifier("retry") }
        } else if !model.isLoaded {
            ProgressView(w("loading")).font(.note).frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.background)
        } else {
            Screen {
                Text(w("title.\(role.rawValue)")).title()
                if model.isOffline { Warning(text: w("offline", model.seenAt.map(model.formats.time) ?? "") + (role == .donor && model.canWriteOffline ? " " + w("offlineNew") : ""), symbol: "wifi.slash") }
                if model.error != nil || model.note != nil { Notice(model: model) }
                if model.me?.noPlace == true { Warning(text: w("places.noPlace")) }
                Card { Go(text: w("inbox.title"), value: Place.notes, end: model.inbox.unread > 0 ? w("inbox.count", model.formats.number(model.inbox.unread)) : nil).accessibilityIdentifier("inbox") }
                if !model.queue.isEmpty { Waiting(model: model) }
                if role != .admin { group(w("groups.\(role.rawValue).mine"), model.mine, none: w("empty.\(role.rawValue)")) }
                group(w("groups.\(role.rawValue).others"), model.others, none: w("emptyOthers"))
                if role == .donor || role == .dispatcher || role == .admin {
                    Card {
                        Go(text: w("closed"), value: Place.closed).accessibilityIdentifier("closed")
                        if role == .admin { Rule(); Go(text: w("totals"), value: Place.totals) }
                    }
                }
            }
            .refreshable { await model.sync(); await model.refresh() }
        }
    }
    private func group(_ title: String, _ offers: [Offer], none: String) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(title).font(.note).foregroundStyle(Theme.soft).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            if offers.isEmpty { Text(none).font(.row).fixedSize(horizontal: false, vertical: true) } else { OfferRows(model: model, offers: offers) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}
struct OfferRows: View {
    let model: AppModel
    let offers: [Offer]
    /// The closed list can hold hundreds. The open ones are few, and rows made all at once keep their place when the text size changes.
    var isLong = false
    var body: some View {
        Group {
            if isLong { LazyVStack(alignment: .leading, spacing: 0) { rows } } else { VStack(alignment: .leading, spacing: 0) { rows } }
        }
        .background(Theme.paper, in: .rect(cornerRadius: Theme.corner))
    }
    private var rows: some View {
        ForEach(offers) { offer in
            if offer.id != offers.first?.id { Rule() }
            NavigationLink(value: Place.offer(offer.id)) { OfferRow(model: model, offer: offer) }.buttonStyle(.plain).accessibilityIdentifier("offer.\(offer.id)")
        }
    }
}
struct OfferRow: View {
    let model: AppModel
    let offer: Offer
    var body: some View {
        let w = model.words, f = model.formats
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                if offer.shown.isEmpty { Text(w("notKnown")).font(.row) }
                ForEach(offer.shown) { line in
                    Text(f.item(line) + (line.quantity == nil ? "" : f.separator + f.amount(line, offer.handover?.counts?[line.lineId] ?? offer.charity?.quantities[line.lineId]))).font(.row).multilineTextAlignment(.leading)
                }
                if let place = model.whereNow(offer) { Text(place).font(.note).foregroundStyle(Theme.soft).multilineTextAlignment(.leading) }
                Beside { state(w); time(f) }.font(.note)
            }
            Chevron()
        }
        .padding(.horizontal, 20).padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
    @ViewBuilder private func state(_ w: Words) -> some View {
        // A rule result has a colour only where the result is the news.
        if let decision = offer.ruleReport?.decision, [.inReview, .onHold, .blocked].contains(offer.status) {
            Label(w("status.\(offer.status.rawValue)"), systemImage: Theme.symbol(decision)).foregroundStyle(Theme.color(decision))
        } else {
            Text(offer.status == .claimed && offer.handover?.locked == true ? w("codeLocked") : w("status.\(offer.status.rawValue)")).foregroundStyle(Theme.soft)
        }
    }
    private func time(_ f: Formats) -> some View { Text(f.at(offer.capturedAt, now: model.now)).foregroundStyle(Theme.soft).monospacedDigit() }
}

/// What was written without a connection, kept on this phone until it is sent.
struct Waiting: View {
    let model: AppModel
    var change: ((String) -> Void)?
    var body: some View {
        let w = model.words
        VStack(alignment: .leading, spacing: 8) {
            Text(w("queued", model.formats.number(model.queue.count))).font(.note).foregroundStyle(Theme.soft)
            Card {
                ForEach(model.queue) { item in
                    if item.id != model.queue.first?.id { Rule() }
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.message ?? "").font(.row).lineLimit(3).accessibilityIdentifier("queued")
                        if item.state == .needsAttention {
                            Text(w("refused")).font(.note).foregroundStyle(Theme.warm)
                            Button(w("remove")) { Task { await model.removeFromQueue(item) } }.buttonStyle(QuietButton())
                            if let change { Button(w("changeFacts")) { change(item.message ?? ""); Task { await model.removeFromQueue(item) } }.buttonStyle(QuietButton()) }
                        }
                    }
                    .padding(20).frame(maxWidth: .infinity, alignment: .leading)
                }
            }
        }
    }
}

/// One question: what is left? The rest is asked afterwards, one thing at a time.
struct GiveView: View {
    let model: AppModel
    @Binding var path: [Place]
    @State private var draft = ""
    @FocusState private var isTyping: Bool

    var body: some View {
        let w = model.words
        Screen {
            Text(w("askLeft")).title()
            if model.error != nil { Notice(model: model) }
            TextField(w("askHint"), text: $draft, prompt: hint(w("askHint")), axis: .vertical)
                .lineLimit(4...10).focused($isTyping).fieldSide(model.lang)
                .accessibilityLabel(w("askLeft")).accessibilityIdentifier("message")
                .padding(20).frame(maxWidth: .infinity, alignment: .topLeading)
                .background(Theme.paper, in: .rect(cornerRadius: Theme.corner))
            if !model.canWriteOffline { Text(w("noStore")).font(.note).foregroundStyle(Theme.soft) }
            if !model.queue.isEmpty { Waiting(model: model) { draft = $0 } }
        } foot: {
            Button {
                isTyping = false
                Task {
                    let result = await model.submit(draft)
                    if result.saved { draft = "" }
                    if let id = result.offer { path.append(.offer(id)) }
                }
            } label: { HStack(spacing: 8) { if model.isBusy { ProgressView() }; Text(model.isBusy ? w("sending") : w("send")) } }
                .buttonStyle(MainButton())
                .accessibilityIdentifier("send")
                .disabled(model.isBusy || !model.canWriteOffline || draft.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
        .toolbar { ToolbarItemGroup(placement: .keyboard) { if isTyping { Spacer(); Button(w("done")) { isTyping = false } } } }
    }
}

/// What waits for the person, the newest first. A request to join is decided on the web.
struct NotesView: View {
    let model: AppModel
    var body: some View {
        let w = model.words, notes = model.inbox.notes
        Screen {
            Text(w("inbox.title")).title()
            Text(notes.isEmpty ? w("inbox.none") : w("inbox.lead")).font(.note).foregroundStyle(Theme.soft)
            if !notes.isEmpty {
                Card {
                    ForEach(notes) { note in
                        if note.id != notes.first?.id { Rule() }
                        if let offer = note.offer {
                            NavigationLink(value: Place.offer(offer)) { NoteRow(model: model, note: note) }.buttonStyle(.plain).accessibilityIdentifier("note.\(note.kind)")
                        } else { NoteRow(model: model, note: note) }
                    }
                }
            }
        } foot: {
            if model.inbox.unread > 0 { Button(w("inbox.all")) { Task { await model.read() } }.buttonStyle(QuietButton()).accessibilityIdentifier("readAll") }
        }
        .plainBar(w("inbox.title"))
    }
}
struct NoteRow: View {
    let model: AppModel
    let note: Inbox.Note
    var body: some View {
        let w = model.words, f = model.formats, at = f.at(note.at, now: model.now)
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(w.has("inbox.kinds.\(note.kind)") ? w("inbox.kinds.\(note.kind)") : w("inbox.title")).font(note.read ? .row : .rowStrong)
                Text(note.read ? at : w("inbox.fresh") + f.separator + at).font(.note).foregroundStyle(Theme.soft)
                if note.offer == nil { Text(w("onTheWeb")).font(.note).foregroundStyle(Theme.soft) }
            }
            .multilineTextAlignment(.leading)
            Spacer(minLength: 0)
            if note.offer != nil { Chevron() }
        }
        .padding(.horizontal, 20).padding(.vertical, 14)
        .frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .contentShape(.rect)
        .accessibilityElement(children: .combine)
    }
}

struct SettingsView: View {
    let model: AppModel
    var body: some View {
        let w = model.words
        Screen {
            Text(w("settings")).title()
            Languages(model: model)
            Card {
                Go(text: w("changePassword"), value: Place.password)
                Rule()
                Button { Task { await model.signOut() } } label: { Text(w("signOut")).font(.row).padding(.horizontal, 20).frame(maxWidth: .infinity, minHeight: 64, alignment: .leading).contentShape(.rect) }
                    .buttonStyle(.plain).accessibilityIdentifier("signOut")
            }
            Text("\(w("staged")) \(w("reader.\(model.me?.reader ?? "offline")"))").font(.note).foregroundStyle(Theme.soft)
        }
    }
}

struct ClosedView: View {
    let model: AppModel
    var isRoot = false
    var body: some View {
        let w = model.words
        Screen {
            Text(w("closed")).title()
            if model.closedOffers.isEmpty { Text(w("emptyClosed")).font(.row) } else { OfferRows(model: model, offers: model.closedOffers, isLong: true) }
            if model.hasOlder { Button(w("more")) { Task { await model.loadOlder() } }.buttonStyle(QuietButton()) }
        }
        .plainBar(w("closed"))
    }
}

/// Five numbers a day read better as a short list than as a table on a phone.
struct TotalsView: View {
    let model: AppModel
    var isRoot = false
    var body: some View {
        let w = model.words, f = model.formats, days = Dictionary(grouping: model.totals, by: \.day)
        Screen {
            Text(w("totals")).title()
            ForEach(days.keys.sorted(by: >), id: \.self) { day in
                let all = days[day] ?? [], sum = { (wanted: Set<Status>) in all.filter { wanted.contains($0.status) }.reduce(0) { $0 + $1.n } }
                VStack(alignment: .leading, spacing: 8) {
                    Text(f.plainDate(day)).font(.note).foregroundStyle(Theme.soft).accessibilityAddTraits(.isHeader)
                    Facts(rows: [
                        (w("offers"), f.number(all.reduce(0) { $0 + $1.n })), (w("totalsReceived"), f.number(sum([.received]))), (w("stopped"), f.number(sum([.blocked]))),
                        (w("turned"), f.number(sum([.declined, .rejected, .expired, .cancelled]))), (w("open"), f.number(all.filter { !$0.status.isClosed }.reduce(0) { $0 + $1.n })),
                    ])
                }
            }
            .monospacedDigit()
        }
        .plainBar(w("totals"))
    }
}
#endif
