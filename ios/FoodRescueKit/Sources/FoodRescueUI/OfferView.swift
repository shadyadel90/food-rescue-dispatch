#if os(iOS)
import FoodRescueCore
import SwiftUI

struct OfferView: View {
    let model: AppModel
    let id: String
    /// One question about one item.
    struct Ask: Hashable { let line: String, question: Question }

    @State private var offer: Offer?
    @State private var form: [LineFacts] = []
    /// Items that somebody looked at and found no date on.
    @State private var noDates: Set<String> = []
    /// The questions that were shown so far. The last one is on the screen. Empty means that nothing is left to ask.
    @State private var trail: [Ask] = []
    @State private var isAtEnd = false
    /// Every question under each other instead of one at a time.
    @State private var isWhole = false
    @State private var isEditing = false
    @State private var isDirty = false
    @State private var isStale = false
    @State private var isAsking = false
    @State private var code: String?
    @State private var typed = ""
    @State private var counts: [String: Int] = [:]
    @State private var torn: Bool?
    @State private var spoiled: Bool?
    /// What the destination says when it signs.
    @State private var sign = Signing()
    /// A dispatcher is choosing why a run ends.
    @State private var isEnding = false
    @State private var looked: [String: Bool] = [:]
    @Environment(\.accessibilityReduceMotion) private var isStill

    var body: some View {
        let w = model.words
        Group {
            if let offer, let me = model.me {
                Screen {
                    if model.error != nil || (model.note != nil && !isEditing) { Notice(model: model) }
                    if isStale {
                        Warning(text: w("changed"))
                        Button(w("show")) { Task { await load() } }.buttonStyle(QuietButton())
                    }
                    if isEditing { facts(offer, me, w) } else { step(offer, me, w) }
                    if !(isEditing && !isWhole) {
                        VStack(spacing: 8) {
                            Fold(w("docket.title")) { DocketView(model: model, offer: offer, form: isEditing ? form : nil) }
                            Fold(w("history")) { history(offer, w) }
                        }
                        .padding(.top, 16)
                    }
                    if canWithdraw(offer, me) { withdraw(w) }
                } foot: {
                    Group { if isEditing { factsFoot(offer, me, w) } else { foot(offer, me, w) } }.disabled(model.isBusy)
                }
            } else if model.error != nil {
                Screen { Notice(model: model) } foot: { Button(w("retry")) { model.error = nil; Task { await load() } }.buttonStyle(MainButton()) }
            } else { ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).background(Theme.background) }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("offer|\(id)|\(offer?.status.rawValue ?? "")")
        .plainBar(offer.map { w("status.\($0.status.rawValue)") } ?? "")
        .task { await load(); await model.read(id) }
        .onChange(of: model.lang) { Task { await load() } }
        .onChange(of: model.seenAt) { news() }
        .onDisappear { if model.phase == .ready { model.error = nil; model.note = nil } } // after a sign-out the note says why
    }
    private func move(_ change: () -> Void) { withAnimation(isStill ? nil : .easeInOut(duration: 0.24), change) }

    // MARK: Loading and running

    private func load() async {
        guard let fresh = await model.offer(id) else { return }
        await show(fresh)
    }
    /// `kept` is what the destination had typed before a refusal, so its page does not blink back to the code.
    private func show(_ new: Offer, keeping kept: Signing? = nil) async {
        offer = new
        isDirty = false; isStale = false; isAsking = false; torn = nil; spoiled = nil; typed = ""; looked = [:]
        form = new.shown.isEmpty ? [.empty()] : new.shown
        noDates = new.confirmedBy == nil ? [] : Set(new.lines.filter { $0.printedDate == nil }.map(\.lineId))
        isEditing = model.me?.role == .donor && new.status.isDraft
        isWhole = false
        trail = []; isAtEnd = false
        if isEditing { ask() }
        counts = Dictionary(uniqueKeysWithValues: new.travelling.map { ($0.id, $0.most) })
        sign = kept ?? Signing(counts: Dictionary(uniqueKeysWithValues: new.carried.map { ($0.id, $0.most) }))
        isEnding = false
        code = nil
        code = await freshCode(new)
    }
    /// The code that this person reads out at the door, if there is one now.
    private func freshCode(_ offer: Offer) async -> String? {
        guard let me = model.me else { return nil }
        switch offer.step(for: me) {
        case .showCode: return await model.handoverCode(id)
        case .showArrival: return offer.arrivalCode?.locked == true ? nil : await model.arrivalCode(id)
        default: return nil
        }
    }
    /// A form that someone is filling in is never drawn over. It says that the offer has moved on.
    private func news() {
        guard let offer, let now = (model.openOffers + model.closedOffers).first(where: { $0.id == id }) else { return }
        let atDoor = now.arrivalCode != offer.arrivalCode || now.arrival != offer.arrival || now.receiptOverdue != offer.receiptOverdue
        if atDoor || now.status != offer.status || now.factsVersion != offer.factsVersion || now.handover != offer.handover || now.claim != offer.claim {
            if isDirty || isEditing { isStale = true } else { Task { await load() } }
        } else {
            // A new code changes nothing in the list, and the first try to read it may have failed.
            Task { if let fresh = await freshCode(offer) { code = fresh } }
        }
    }
    private func run(_ command: Command) {
        Task {
            let kept = (form, torn, spoiled, counts, noDates, isWhole)
            var signed = sign
            guard let seen = offer?.factsVersion, let new = await model.run(command, on: id, seen: seen) else { return }
            signed.isRefusing = false
            if !model.stopped.isEmpty { signed.late = model.stopped }
            let isRefused = new.status == .pickedUp && model.error != nil
            await show(new, keeping: isRefused ? signed : nil)
            // After a refusal, what the person typed is still there. Only a wrong code is cleared.
            if model.error != nil, !model.factsMoved, case .confirmFacts = command { (form, noDates, isWhole) = (kept.0, kept.4, kept.5); isEditing = true; ask() }
            if new.status == .claimed { (torn, spoiled, counts) = (kept.1, kept.2, kept.3) }
            if isRefused { isDirty = true }
        }
    }

    // MARK: One question at a time

    private func isLabelUnread(_ line: LineFacts) -> Bool { offer?.draftLines.first { $0.lineId == line.lineId }?.printedDate?.kind == "unreadable" }
    private func isLabelRead(_ line: LineFacts) -> Bool { offer?.draftLines.first { $0.lineId == line.lineId }?.printedDate?.date != nil }
    /// What nobody has answered yet and was not shown before.
    private var open: [Ask] {
        form.flatMap { line in
            line.questions(isLabelUnread: isLabelUnread(line), isLabelRead: isLabelRead(line)).filter { !line.answers($0, saidNoDate: noDates.contains(line.lineId)) }.map { Ask(line: line.lineId, question: $0) }
        }
        .filter { !trail.contains($0) }
    }
    private func ask() { if let next = open.first { trail.append(next); isAtEnd = false } else { isAtEnd = true } }
    private func previous() { if isAtEnd { isAtEnd = false } else { trail.removeLast() } }

    @ViewBuilder private func facts(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        let f = model.formats, said = form.map { f.said($0, now: model.now) }.filter { !$0.isEmpty }
        if !isWhole, !isAtEnd, let now = trail.last, let i = form.firstIndex(where: { $0.lineId == now.line }) {
            let all = trail.count + open.count
            VStack(alignment: .leading, spacing: 12) {
                Text(w("askNo", f.number(trail.count), f.number(all))).font(.note).foregroundStyle(Theme.soft)
                ProgressView(value: Double(trail.count), total: Double(max(all, 1))).tint(Theme.accent).accessibilityHidden(true)
            }
            if !said.isEmpty {
                VStack(alignment: .leading, spacing: 4) { ForEach(said, id: \.self) { Text(verbatim: "\($0).") } }.font(.note).foregroundStyle(Theme.soft).fixedSize(horizontal: false, vertical: true)
            }
            if form.count > 1 { Text(w("line", f.number(i + 1)) + f.separator + f.item(form[i])).font(.part) }
            QuestionView(model: model, question: now.question, line: line(i), saidNoDate: saidNoDate(now.line), isLabelUnread: isLabelUnread(form[i]))
                .id(now)
                .transition(isStill ? .identity : .asymmetric(insertion: .opacity.combined(with: .offset(y: 8)), removal: .opacity))
            Button(w("everyDetail")) { move { isWhole = true } }.buttonStyle(QuietButton()).accessibilityIdentifier("everyDetail")
        } else {
            Text(offer.draftLines.isEmpty && offer.confirmedBy == nil && !isAtEnd ? w("byHand") : isWhole ? w("readback") : w("right")).title()
            ForEach(offer.openWarnings) { warning in if let text = offer.says(warning) { Warning(text: text) } }
            if isWhole {
                ForEach($form) { $line in
                    FactsForm(model: model, line: $line, saidNoDate: saidNoDate(line.lineId), title: form.count > 1 ? w("line", f.number((form.firstIndex { $0.id == line.id } ?? 0) + 1)) : nil,
                              isLabelUnread: isLabelUnread(line), isLabelRead: isLabelRead(line))
                }
            } else {
                ForEach(form) { line in Facts(rows: summary(line, w, f)) }
                Button(w("everyDetail")) { move { isWhole = true } }.buttonStyle(QuietButton()).accessibilityIdentifier("everyDetail")
            }
        }
    }
    private func line(_ i: Int) -> Binding<LineFacts> { Binding(get: { form.indices.contains(i) ? form[i] : .empty() }, set: { new in if form.indices.contains(i), form[i] != new { form[i] = new; isDirty = true } }) }
    private func saidNoDate(_ id: String) -> Binding<Bool> { Binding(get: { noDates.contains(id) }, set: { if $0 { noDates.insert(id) } else { noDates.remove(id) }; isDirty = true }) }
    private func summary(_ line: LineFacts, _ w: Words, _ f: Formats) -> [(name: String, value: String)] {
        let asked = line.questions(isLabelUnread: isLabelUnread(line), isLabelRead: isLabelRead(line))
        var rows = [(w("docket.items"), line.itemCode == nil && line.quantity == nil ? w("notKnown") : f.item(line) + f.separator + f.amount(line))]
        if asked.contains(.keptAs) { rows.append((w("docket.kept"), f.kept(line))) }
        if asked.contains(.made) { rows.append((w("docket.baked"), line.bakedAt.map { f.dayAndTime($0, now: model.now) } ?? w("notKnown"))) }
        if asked.contains(.date) || line.printedDate != nil { rows.append((w("docket.date"), f.printed(line))) }
        rows.append((w("docket.allergens"), line.allergenCheckExhausted ? w("dontKnow") : f.allergens(line)))
        return rows
    }
    @ViewBuilder private func factsFoot(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        if !isWhole && !isAtEnd {
            Button(w("next")) { move { ask() } }.buttonStyle(MainButton()).accessibilityIdentifier("next")
            if trail.count > 1 { Button(w("previous")) { move { previous() } }.buttonStyle(QuietButton()) }
        } else {
            // A look by a dispatcher belongs to the facts it was made on, so changed facts need a new one.
            Button(w("confirm")) { run(.confirmFacts(form.map(\.unreviewed))) }.buttonStyle(MainButton()).accessibilityIdentifier("confirm")
            if offer.confirmedBy != nil || me.role == .dispatcher { Button(w("keep")) { Task { await show(offer); isEditing = false } }.buttonStyle(QuietButton()) } else if !isWhole && !trail.isEmpty { Button(w("previous")) { move { previous() } }.buttonStyle(QuietButton()) }
        }
    }

    // MARK: What this person can do now

    @ViewBuilder private func step(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        let f = model.formats, place = offer.place ?? me.place, state = w("status.\(offer.status.rawValue)")
        switch offer.step(for: me) {
        case .wait(let key): Middle(sign: .symbol("clock", isProblem: false), title: state, text: waitText(offer, key, w))
            came(offer, w, f)
        case .closed:
            let good = offer.status == .received, ended = offer.closure.map { w("closing.ended") + "\n" + w("closing.reasons.\($0.reason)") }
            Middle(sign: good ? .crate : .symbol("archivebox", isProblem: false), title: state, text: ended ?? (w.has("over.\(offer.status.rawValue)") ? w("over.\(offer.status.rawValue)") : nil))
            came(offer, w, f)
        case .result:
            RulingView(model: model, offer: offer)
            if offer.status == .inReview && me.role == .donor { Text(w("waits.dispatcher")).font(.row) }
        case .stateFacts: Text(w("byHand")).title()
        case .offerToState: Middle(sign: .symbol("clock", isProblem: false), title: waitText(offer, "waits.donor", w), text: w("stateHint"))
        case .settle:
            RulingView(model: model, offer: offer)
            orders(offer, w)
            Text(w("whatNext")).font(.part).accessibilityAddTraits(.isHeader)
            settle(offer, w)
        case .approve, .colleague:
            RulingView(model: model, offer: offer)
            orders(offer, w)
            Facts(rows: travels(offer, w, f) + [(w("dropoff"), f.at(place.dropoffAt, now: model.now)), (w("closes"), f.clock(place.closes))])
            if offer.step(for: me) == .colleague { Warning(text: w("needsColleague"), symbol: "person.2") } else { Text(w("approveHint")).font(.note).foregroundStyle(Theme.soft) }
        case .answer:
            Middle(sign: .none, title: w("accepting"), text: offer.answerBy.map { w("places.answerBy", f.at($0, now: model.now)) })
            counters(offer, f) { f.item($0) }
            Facts(rows: offer.travelling.map { (w("docket.allergens"), f.allergens($0.line)) } + [(w("dropoff"), f.at(place.dropoffAt, now: model.now))])
        case .take:
            Text(w("claim")).title()
            Trip(from: (model.donor(offer), w("pickup"), f.at(place.pickupAt, now: model.now)), to: (model.receiver(offer), w("dropoff"), f.at(place.dropoffAt, now: model.now)))
            Facts(rows: travels(offer, w, f) + [(w("distance"), f.distance(place.meters)), (w("closes"), f.clock(place.closes))])
        case .showCode:
            Middle(sign: .none, title: w("codeWord"), text: w("codeTell"))
            shownCode(f, id: "handoverCode")
        case .runDesk:
            let locked = offer.handover?.locked == true
            Middle(sign: .symbol(locked ? "lock" : "clock", isProblem: locked), title: locked ? w("codeLocked") : state, text: locked ? w("locked") : w("settled"))
        case .handover: handover(offer, w, f)
        case .arrive: arrive(offer, w, f)
        case .showArrival: if sign.isAlone { signing(offer, w, f) } else { arrivalCode(offer, w, f) }
        case .arrivalDesk:
            let locked = offer.arrivalCode?.locked == true
            Middle(sign: .symbol(locked ? "lock" : "clock", isProblem: locked), title: state, text: locked ? w("arrival.lockedDesk") : waitText(offer, "travelling", w))
        case .endRun: endRun(offer, w, f)
        case .receive: signing(offer, w, f)
        }
    }
    /// What the offer waits for, with the name of the place in it where there is one.
    private func waitText(_ offer: Offer, _ key: String, _ w: Words) -> String {
        let from = model.donor(offer), to = model.receiver(offer)
        switch key {
        case "waits.donor" where !from.isEmpty: return w("named.donor", from)
        case "waits.charity" where !to.isEmpty: return w("named.charity", to)
        case "travelling" where !to.isEmpty: return w("named.travelling", to)
        case "arrived" where !to.isEmpty: return w("named.arrived", to)
        default: return w(key)
        }
    }
    @ViewBuilder private func foot(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        switch offer.step(for: me) {
        case .wait, .closed: EmptyView()
        case .result: if me.role == .donor && !offer.status.isClosed { edit(w, isMain: offer.status == .onHold) }
        case .stateFacts: edit(w, isMain: true)
        case .offerToState: Button(w("state")) { move { isEditing = true; isWhole = true } }.buttonStyle(MainButton())
        case .settle, .colleague: edit(w, isMain: false)
        case .approve:
            Button(w("approve")) { run(.approve) }.buttonStyle(MainButton()).accessibilityIdentifier("approve")
            edit(w, isMain: false)
        case .answer:
            let all = offer.travelling.allSatisfy { counts[$0.id] == $0.most }, none = offer.travelling.allSatisfy { counts[$0.id] == 0 }
            Button(all ? w("accept") : w("acceptPart")) { run(all ? .accept : .acceptPart(counts)) }.buttonStyle(MainButton()).accessibilityIdentifier("accept").disabled(none)
            Button(w("decline")) { run(.decline) }.buttonStyle(QuietButton())
        case .take: Button(w("claim")) { run(.claim) }.buttonStyle(MainButton()).accessibilityIdentifier("claim")
        case .showCode: EmptyView()
        case .runDesk:
            Button(w("reissue")) { run(.reissueCode) }.buttonStyle(MainButton())
            Button(w("release")) { run(.releaseClaim) }.buttonStyle(QuietButton())
        case .handover:
            Button(w("handover")) {
                guard let torn, let spoiled else { model.error = w("answerBoth"); return }
                run(.handover(code: Formats.western(typed), counts: counts, spoiled: spoiled, torn: torn))
            }
            .buttonStyle(MainButton()).accessibilityIdentifier("handover").disabled(typed.count != 4)
            Button(w("release")) { run(.releaseClaim) }.buttonStyle(QuietButton())
        case .arrive:
            Button(w("arrival.arrive")) { run(.arrive(code: Formats.western(typed))) }.buttonStyle(MainButton()).accessibilityIdentifier("arrive").disabled(typed.count != 4)
        case .showArrival:
            if sign.isAlone { signingFoot(offer, w) } else { Button(w("arrival.alone")) { alone(true) }.buttonStyle(QuietButton()).accessibilityIdentifier("alone") }
        case .arrivalDesk: newArrivalCode(w)
        case .endRun:
            if isEnding {
                Button(w("closing.keep")) { isEnding = false }.buttonStyle(MainButton())
            } else {
                Button(w("closing.end")) { isEnding = true }.buttonStyle(QuietButton()).accessibilityIdentifier("endRun")
                if offer.arrival == nil { newArrivalCode(w) }
            }
        case .receive: signingFoot(offer, w)
        }
    }
    @ViewBuilder private func edit(_ w: Words, isMain: Bool) -> some View {
        let button = Button(w("changeFacts")) { move { isEditing = true; isWhole = true } }
        if isMain { button.buttonStyle(MainButton()) } else { button.buttonStyle(QuietButton()) }
    }
    private func travels(_ offer: Offer, _ w: Words, _ f: Formats) -> [(name: String, value: String)] {
        [(w("travels"), offer.travelling.map { f.item($0.line) + f.separator + f.amount($0.line, $0.most) }.joined(separator: "\n"))]
    }
    private func counters(_ offer: Offer, _ f: Formats, _ label: @escaping (LineFacts) -> String) -> some View {
        VStack(spacing: 24) {
            ForEach(offer.travelling) { x in
                let id = x.id, now = counts[id] ?? x.most
                Counter(w: model.words, label: label(x.line), number: f.number(now), value: Binding(get: { counts[id] ?? x.most }, set: { counts[id] = $0; isDirty = true }), most: x.most, id: "count.\(id)")
            }
        }
        .padding(.vertical, 16)
    }

    private func canWithdraw(_ offer: Offer, _ me: Me) -> Bool { offer.canWithdraw(me.role) && (!isEditing || (offer.confirmedBy == nil && (isWhole || isAtEnd))) }
    @ViewBuilder private func withdraw(_ w: Words) -> some View {
        Button(w("withdraw")) { isAsking = true }.buttonStyle(QuietButton())
            .confirmationDialog(w("withdrawSure"), isPresented: $isAsking, titleVisibility: .visible) {
                Button(w("withdraw"), role: .destructive) { run(.cancel) }
                Button(w("keep"), role: .cancel) {}
            }
    }

    @ViewBuilder private func orders(_ offer: Offer, _ w: Words) -> some View {
        if let orders = offer.orders, !orders.isEmpty {
            Warning(text: w("flagged"))
            Text(orders.joined(separator: " "))
            Text(w("flaggedNote")).font(.note).foregroundStyle(Theme.soft)
        }
    }
    @ViewBuilder private func settle(_ offer: Offer, _ w: Words) -> some View {
        ForEach(offer.openWarnings) { warning in
            switch warning.code {
            case "possible_mould", "possible_spoilage":
                VStack(alignment: .leading, spacing: 12) {
                    Text(w("mouldAsk"))
                    Choices(options: [.init(id: "not_present", text: w("mouldNo")), .init(id: "confirmed", text: w("mouldYes"))], chosen: nil, columns: 2) { run(.resolveWarning(id: warning.id, finding: $0)) }
                }
            case "safety_fact_changed":
                VStack(alignment: .leading, spacing: 12) {
                    Text(w("changedAsk"))
                    Button(w("changedOk")) { run(.resolveWarning(id: warning.id, finding: "corrected")) }.buttonStyle(ChoiceButton(isChosen: false))
                }
            case "unsupported_evidence", "low_confidence":
                VStack(alignment: .leading, spacing: 12) {
                    if let text = offer.says(warning) { Text(text) }
                    Button(w("genericResolve")) { run(.resolveWarning(id: warning.id, finding: "corrected")) }.buttonStyle(ChoiceButton(isChosen: false))
                }
            default: EmptyView() // settled by correcting the facts
            }
        }
        look(offer, w)
    }
    /// Food that no official rule clears waits here for a dispatcher's own look. It never settles a limit or a missing fact.
    @ViewBuilder private func look(_ offer: Offer, _ w: Words) -> some View {
        let looks = offer.looks, food = looks.contains(where: \.isFood)
        if !looks.isEmpty {
            VStack(alignment: .leading, spacing: 16) {
                if looks.contains(where: \.isDate) { Text(w("quality")) }
                if food { Text(w("reviewAsk")) }
                if looks.count == 1 {
                    Button(food ? w("reviewOk") : w("qualityOk")) { answer(offer, [looks[0].id: true]) }.buttonStyle(MainButton()).accessibilityIdentifier("look.ok")
                    Button(food ? w("reviewNo") : w("qualityBad")) { answer(offer, [looks[0].id: false]) }.buttonStyle(QuietButton()).accessibilityIdentifier("look.no")
                } else {
                    ForEach(looks) { look in
                        YesNo(w: w, question: w("reviewLine", model.formats.item(look.line)), value: Binding(get: { looked[look.id] }, set: { looked[look.id] = $0; isDirty = true }), id: "look.\(look.id)")
                    }
                    Button(w("reviewSave")) { answer(offer, looked) }.buttonStyle(MainButton()).accessibilityIdentifier("look.save")
                }
            }
        }
    }
    private func answer(_ offer: Offer, _ answers: [String: Bool]) {
        guard let lines = offer.looked(answers) else { model.error = model.words("reviewAll"); return }
        run(.confirmFacts(lines))
    }

    @ViewBuilder private func handover(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        let from = model.donor(offer), label = from.isEmpty ? w("code") : w("named.code", from)
        Middle(sign: .none, title: label)
        if let told = offer.told { saidAtDoor(w("practice.told.source", told)) }
        codeField(label, attempts: offer.handover?.attempts ?? 0, id: "code", w, f)
        counters(offer, f) { w("count", f.item($0)) }
        YesNo(w: w, question: w("torn"), value: $torn, id: "torn")
        YesNo(w: w, question: w("doorSpoil"), value: $spoiled, id: "doorSpoil")
    }
    /// Four digits that somebody at the door reads out.
    private func codeField(_ label: String, attempts: Int, id: String, _ w: Words, _ f: Formats) -> some View {
        VStack(spacing: 12) {
            // The squares show what is typed. The field itself lies over them, so a tap anywhere on them opens the keyboard.
            Squares(digits: typed.map { f.digits(String($0)) }, isWrong: attempts > 0 && typed.isEmpty).accessibilityHidden(true)
                .overlay {
                    TextField("", text: $typed)
                        .keyboardType(.numberPad).textContentType(.oneTimeCode)
                        .foregroundStyle(.clear).tint(.clear)
                        .frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(.rect)
                        .environment(\.layoutDirection, .leftToRight)
                        .accessibilityLabel(label).accessibilityIdentifier(id)
                        .onChange(of: typed) { _, new in typed = String(new.filter(\.isNumber).prefix(4)); isDirty = isDirty || !typed.isEmpty }
                }
            if attempts > 0 { Text(w("wrong", f.number(5 - attempts))).font(.note).foregroundStyle(Theme.warm).multilineTextAlignment(.center) }
        }
        .frame(maxWidth: .infinity)
    }
    /// The code that this person reads out. VoiceOver reads it digit by digit.
    private func shownCode(_ f: Formats, id: String) -> some View {
        Squares(digits: code.map { f.digits($0).map(String.init) } ?? [])
            .frame(maxWidth: .infinity)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(code.map { $0.map(String.init).joined(separator: " ") } ?? "").accessibilityIdentifier(id)
    }
    private func saidAtDoor(_ text: String) -> some View { Text(text).font(.row).multilineTextAlignment(.center).frame(maxWidth: .infinity) }

    // MARK: The second door

    /// The volunteer types the code of the destination. That moment is the arrival.
    @ViewBuilder private func arrive(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        let to = model.receiver(offer)
        Middle(sign: .none, title: w("arrival.atDoor"), text: w("named.arriveHint", to))
        if let told = offer.told { saidAtDoor(w("practice.told.destination", told)) }
        codeField(w("named.code", to), attempts: offer.arrivalCode?.attempts ?? 0, id: "arrivalTyped", w, f)
    }
    @ViewBuilder private func arrivalCode(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        if offer.arrivalCode?.locked == true {
            Middle(sign: .symbol("lock", isProblem: true), title: w("arrival.codeTitle"), text: w("locked"))
        } else {
            Middle(sign: .none, title: w("arrival.codeTitle"), text: w("arrival.codeTell"))
            shownCode(f, id: "arrivalCode")
        }
    }
    private func newArrivalCode(_ w: Words) -> some View {
        Button(w("arrival.newCode")) { run(.reissueArrivalCode) }.buttonStyle(QuietButton()).accessibilityIdentifier("reissueArrival")
    }
    /// The destination signs without the volunteer's phone, or goes back to the code.
    private func alone(_ isAlone: Bool) {
        sign.isAlone = isAlone
        sign.isRefusing = false
        sign.late = []
        isDirty = isAlone
        model.error = nil
    }
    /// A count for each item, and a reason for the rest. Food that came too late has no count, so there is nothing to press past.
    @ViewBuilder private func signing(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        if sign.isRefusing {
            Middle(sign: .none, title: w("arrival.refuseAll"))
            Choices(options: refusals(w), chosen: nil, columns: 1) { receive(offer, good: false, reason: $0) }
        } else {
            Middle(sign: .crate, title: w("receiptAsk"), text: offer.arrival.map { w("arrival.at.code", f.at($0.at, now: model.now)) })
            Facts(rows: offer.carried.map { (w("carried"), f.item($0.line) + f.separator + f.amount($0.line, $0.most)) })
            if offer.arrival == nil { stated(offer, w, f) }
            late(offer, offer.late(sign), w, f)
            ForEach(offer.inTime(sign)) { x in taken(x, w, f) }
        }
    }
    private func refusals(_ w: Words) -> [Choices.Option] { Reasons.refuse.map { .init(id: $0, text: w("arrival.reasons.\($0)")) } }
    /// The time that the destination states. It starts empty, and each press is five minutes.
    private func stated(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        VStack(spacing: 8) {
            // The counter always stands between one less and one more, so it only says which way was pressed.
            Counter(w: w, label: w("arrival.when"), number: sign.arrivedAt.map { f.at($0, now: model.now) } ?? w("noAnswer"),
                    value: Binding(get: { 1 }, set: { sign.arrivedAt = offer.stepArrival(sign.arrivedAt, by: $0 - 1, now: model.now); sign.late = []; isDirty = true }), most: 2, id: "arrived", isWords: true)
            Text(w("arrival.whenHint")).font(.note).foregroundStyle(Theme.soft).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
    }
    private func taken(_ x: Offer.Travelling, _ w: Words, _ f: Formats) -> some View {
        let id = x.id, now = sign.counts[id] ?? x.most
        return VStack(spacing: 24) {
            Counter(w: w, label: w("arrival.take", f.item(x.line)), number: f.number(now), value: Binding(get: { sign.counts[id] ?? x.most }, set: { sign.counts[id] = $0; isDirty = true }), most: x.most, id: "take.\(id)")
            if now < x.most {
                VStack(alignment: .leading, spacing: 12) {
                    Text(w("arrival.why")).font(.part).fixedSize(horizontal: false, vertical: true)
                    Choices(options: refusals(w), chosen: sign.why[id], columns: 1) { sign.why[id] = $0; isDirty = true }
                }
                .accessibilityElement(children: .contain)
                .accessibilityLabel(w("arrival.why"))
                .accessibilityIdentifier("why.\(id)")
            }
        }
        .padding(.vertical, 16)
    }
    @ViewBuilder private func signingFoot(_ offer: Offer, _ w: Words) -> some View {
        if sign.isRefusing {
            Button(w("arrival.keep")) { sign.isRefusing = false }.buttonStyle(MainButton())
        } else {
            if offer.inTime(sign).isEmpty {
                Button(w("arrival.lateAll")) { receive(offer, good: false) }.buttonStyle(MainButton()).accessibilityIdentifier("lateAll")
            } else {
                Button(w("received")) { receive(offer, good: true) }.buttonStyle(MainButton()).accessibilityIdentifier("received")
                Button(w("refuse")) { sign.isRefusing = true; isDirty = true }.buttonStyle(QuietButton()).accessibilityIdentifier("refuse")
            }
            if offer.arrival == nil && offer.arrivalCode != nil { Button(w("arrival.back")) { alone(false) }.buttonStyle(QuietButton()) }
        }
    }
    private func receive(_ offer: Offer, good: Bool, reason: String? = nil) {
        switch offer.signature(sign, good: good, reason: reason) {
        case .command(let command): run(command)
        case .missing(let key):
            sign.isRefusing = false
            model.error = model.words(key)
        }
    }
    /// What the arrival check stopped.
    @ViewBuilder private func late(_ offer: Offer, _ results: [Offer.Report.Result], _ w: Words, _ f: Formats) -> some View {
        if !results.isEmpty {
            Facts(rows: results.map { result in
                let item = offer.lines.first { $0.lineId == result.lineId }.map { f.item($0) } ?? ""
                return (item, w("arrival.reasons.rules") + f.separator + w("ruleName", result.ruleId, w("rule.\(result.ruleId)")))
            })
            Warning(text: w("arrival.late"))
        }
    }
    /// When the food came, and what became of each item. Nothing for a run from before the arrival check.
    @ViewBuilder private func came(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        if let arrival = offer.arrival {
            Text(cameAt(arrival, model.receiver(offer), w, f)).font(.row)
            if let lines = offer.receipt?.lines {
                Facts(rows: offer.carried.compactMap { x in lines[x.id].map { (f.item(x.line), outcome(x.line, $0, w, f)) } })
            } else if arrival.report.results.isEmpty {
                Text(w("arrival.inTime")).font(.row)
            } else {
                late(offer, arrival.report.results, w, f)
            }
        }
    }
    private func cameAt(_ arrival: Offer.Arrival, _ to: String, _ w: Words, _ f: Formats) -> String {
        let at = f.at(arrival.at, now: model.now)
        switch arrival.how {
        case "code": return w("arrival.at.code", at)
        case "stated": return w("named.stated", to, at)
        default: return w("named.signed", to, at)
        }
    }
    private func outcome(_ line: LineFacts, _ got: Offer.Receipt.Line, _ w: Words, _ f: Formats) -> String {
        var parts: [String] = []
        if got.received > 0 { parts.append(w("arrival.received") + ": " + f.amount(line, got.received)) }
        if got.refused > 0 { parts.append(w("arrival.refused") + ": " + f.amount(line, got.refused)) }
        if got.refused > 0, let reason = got.reason { parts.append(w("arrival.reasons.\(reason)")) }
        return parts.joined(separator: "\n")
    }
    /// Nobody signed in time. A dispatcher may end the run, and it never counts as received.
    @ViewBuilder private func endRun(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        if isEnding {
            Middle(sign: .none, title: w("closing.end"), text: w("closing.sure"))
            Choices(options: Reasons.close.map { .init(id: $0, text: w("closing.reasons.\($0)")) }, chosen: nil, columns: 1) { run(.closeUnconfirmed($0)) }
        } else {
            Middle(sign: .symbol("clock", isProblem: true), title: w("status.\(offer.status.rawValue)"), text: w("closing.overdue"))
            came(offer, w, f)
        }
    }

    private func history(_ offer: Offer, _ w: Words) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            ForEach(offer.events, id: \.seq) { event in
                VStack(alignment: .leading, spacing: 2) {
                    Text(w.has("events.\(event.type)") ? w("events.\(event.type)") : event.type).font(.row)
                    Text(w("who.\(event.actor.role?.rawValue ?? event.actor.kind)") + model.formats.separator + model.formats.at(event.at, now: model.now)).font(.note).foregroundStyle(Theme.soft)
                }
                .accessibilityElement(children: .combine)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

/// From one door to the other, with the time at each.
struct Trip: View {
    let from: (place: String, name: String, time: String)
    let to: (place: String, name: String, time: String)
    var body: some View {
        Card {
            stop(from, "circle.fill")
            Rule()
            stop(to, "circle")
        }
    }
    private func stop(_ x: (place: String, name: String, time: String), _ dot: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 12) {
            Image(systemName: dot).font(.system(size: 9)).foregroundStyle(Theme.accent).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 2) { Text(x.place).font(.row); Text(verbatim: "\(x.name) \(x.time)").font(.note).foregroundStyle(Theme.soft) }
            Spacer(minLength: 0)
        }
        .padding(.horizontal, 20).padding(.vertical, 14).frame(maxWidth: .infinity, minHeight: 72, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}

struct RulingView: View {
    let model: AppModel
    let offer: Offer
    var body: some View {
        if let report = offer.ruleReport {
            let w = model.words, f = model.formats, says = offer.says?.results ?? []
            let findings = zip(report.results, says).filter { $0.0.outcome != .pass }
            let failed = Set(findings.map { $0.0.ruleId }), passed = Set(report.results.map(\.ruleId)).subtracting(failed)
            Middle(sign: report.decision == .allow ? .crate : .symbol(report.decision == .hold ? "pause" : "xmark", isProblem: true), title: w("decided.\(report.decision.rawValue)"), text: w("explain.\(report.decision.rawValue)"))
            if offer.lines.count > 1 {
                Facts(rows: report.lines.compactMap { line in offer.lines.first { $0.lineId == line.lineId }.map { (f.item($0), w("decision.\(line.decision.rawValue)")) } })
            }
            if !findings.isEmpty {
                Card {
                    ForEach(Array(findings.enumerated()), id: \.offset) { i, finding in
                        if i > 0 { Rule() }
                        HStack(alignment: .firstTextBaseline, spacing: 12) {
                            Image(systemName: finding.0.outcome == .block ? "xmark.circle" : "pause.circle").font(.row).foregroundStyle(Theme.warm).accessibilityHidden(true)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(finding.1).font(.rowStrong)
                                Text(w("ruleName", finding.0.ruleId, w("rule.\(finding.0.ruleId)"))).font(.note).foregroundStyle(Theme.soft)
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                        }
                        .padding(20)
                        .accessibilityElement(children: .combine)
                    }
                }
            }
            Fold(w("passed", f.number(passed.count))) {
                VStack(alignment: .leading, spacing: 8) {
                    ForEach(passed.sorted { $0.localizedStandardCompare($1) == .orderedAscending }, id: \.self) { Text("\($0) \(w("rule.\($0)"))").font(.note) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            }
        }
    }
}
#endif
