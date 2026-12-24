#if os(iOS)
import FoodRescueCore
import SwiftUI

struct OfferView: View {
    let model: AppModel
    let id: String
    @State private var offer: Offer?
    @State private var form: [LineFacts] = []
    @State private var isEditing = false
    @State private var isDirty = false
    @State private var isStale = false
    @State private var isAsking = false
    @State private var code: String?
    @State private var typed = ""
    @State private var counts: [String: Int] = [:]
    @State private var torn: Bool?
    @State private var spoiled: Bool?

    var body: some View {
        let w = model.words
        ScrollView {
            if let offer, let me = model.me {
                VStack(alignment: .leading, spacing: 20) {
                    Notice(model: model)
                    if isStale {
                        Text(w("changed")).foregroundStyle(Theme.hold)
                        Button(w("show")) { Task { await load() } }.buttonStyle(QuietButton())
                    }
                    if isEditing { stateFacts(offer, me, w) } else { step(offer, me, w) }
                    DocketView(model: model, offer: offer, form: isEditing ? form : nil)
                    history(offer, w)
                }
                .padding()
            } else if model.error != nil {
                VStack(spacing: 12) {
                    Notice(model: model)
                    Button(w("retry")) { model.error = nil; Task { await load() } }.buttonStyle(QuietButton())
                }
                .padding()
            } else { ProgressView().padding(.top, 80) }
        }
        .accessibilityIdentifier("offer|\(id)|\(offer?.status.rawValue ?? "")")
        .background(Theme.background)
        .navigationTitle(offer.map { w("status.\($0.status.rawValue)") } ?? "")
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .onChange(of: model.lang) { Task { await load() } }
        .onChange(of: model.seenAt) { news() }
        .onDisappear { if model.phase == .ready { model.error = nil; model.note = nil } } // after a sign-out the note says why
        .disabled(model.isBusy)
    }

    // MARK: Loading and running

    private func load() async {
        guard let fresh = await model.offer(id) else { return }
        await show(fresh)
    }
    private func show(_ new: Offer) async {
        offer = new
        isDirty = false; isStale = false; isAsking = false; torn = nil; spoiled = nil; typed = ""
        form = new.shown.isEmpty ? [.empty()] : new.shown
        isEditing = model.me?.role == .donor && [.captured, .needsInfo, .readBack].contains(new.status)
        counts = Dictionary(uniqueKeysWithValues: new.travelling.map { ($0.id, $0.most) })
        code = nil
        if let me = model.me, new.step(for: me) == .showCode { code = await model.handoverCode(id) }
    }
    /// A form that someone is filling in is never drawn over. It says that the offer has moved on.
    private func news() {
        guard let offer, let now = (model.openOffers + model.closedOffers).first(where: { $0.id == id }) else { return }
        if now.status != offer.status || now.factsVersion != offer.factsVersion || now.handover != offer.handover || now.claim != offer.claim {
            if isDirty || isEditing { isStale = true } else { Task { await load() } }
        } else if let me = model.me, offer.step(for: me) == .showCode {
            // A new code changes nothing in the list, and the first try to read it may have failed.
            Task { if let fresh = await model.handoverCode(id) { code = fresh } }
        }
    }
    private func run(_ command: Command) {
        Task {
            let kept = (form, torn, spoiled, counts)
            guard let seen = offer?.factsVersion, let new = await model.run(command, on: id, seen: seen) else { return }
            await show(new)
            // After a refusal, what the person typed is still there. Only a wrong code is cleared.
            if model.error != nil, !model.factsMoved, case .confirmFacts = command { form = kept.0; isEditing = true }
            if new.status == .claimed { (torn, spoiled, counts) = (kept.1, kept.2, kept.3) }
        }
    }

    // MARK: What this person can do now

    @ViewBuilder private func step(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        let f = model.formats, place = offer.place ?? me.place
        switch offer.step(for: me) {
        case .wait(let key): Text(w(key))
        case .closed: Text(w.has("over.\(offer.status.rawValue)") ? w("over.\(offer.status.rawValue)") : w("status.\(offer.status.rawValue)"))
        case .result:
            RulingView(model: model, offer: offer)
            if offer.status == .inReview && me.role == .donor { Text(w("waits.dispatcher")) }
            if me.role == .donor && !offer.status.isClosed { edit(w) }
        case .stateFacts: Text(w("byHand")); edit(w)
        case .offerToState:
            Text(w("waits.donor"))
            Button(w("state")) { isEditing = true }.buttonStyle(QuietButton())
            Text(w("stateHint")).font(.footnote).foregroundStyle(Theme.soft)
        case .settle:
            RulingView(model: model, offer: offer)
            settle(offer, w)
            edit(w)
        case .approve:
            RulingView(model: model, offer: offer)
            travels(offer, w, f)
            Fact(name: w("dropoff"), value: f.at(place.dropoffAt, now: model.now))
            Fact(name: w("closes"), value: f.clock(place.closes))
            Text(w("approveHint")).font(.footnote).foregroundStyle(Theme.soft)
            Button(w("approve")) { run(.approve) }.buttonStyle(MainButton()).accessibilityIdentifier("approve")
            edit(w)
        case .colleague:
            RulingView(model: model, offer: offer)
            Text(w("needsColleague")).foregroundStyle(Theme.hold)
        case .answer:
            Text(w("accepting")).font(.title2.weight(.semibold))
            Fact(name: w("dropoff"), value: f.at(place.dropoffAt, now: model.now))
            ForEach(offer.travelling) { Fact(name: w("docket.allergens"), value: f.allergens($0.line)) }
            countSteppers(offer, f) { f.item($0) }
            Button(isWhole(offer) ? w("accept") : w("acceptPart")) { run(isWhole(offer) ? .accept : .acceptPart(counts)) }.buttonStyle(MainButton()).accessibilityIdentifier("accept")
            Button(w("decline")) { run(.decline) }.buttonStyle(QuietButton())
        case .take:
            Fact(name: w("pickup"), value: model.donor(offer) + f.separator + f.at(place.pickupAt, now: model.now))
            Fact(name: w("dropoff"), value: model.receiver(offer) + f.separator + f.at(place.dropoffAt, now: model.now))
            Fact(name: w("distance"), value: f.distance(place.meters))
            travels(offer, w, f)
            Button(w("claim")) { run(.claim) }.buttonStyle(MainButton()).accessibilityIdentifier("claim")
        case .showCode:
            VStack(spacing: 8) {
                Text(w("codeWord")).foregroundStyle(Theme.soft)
                Text(code.map(f.digits) ?? " ").font(.system(size: 56, weight: .semibold, design: .rounded)).monospacedDigit().kerning(6)
                    .environment(\.layoutDirection, .leftToRight)
                    .accessibilityLabel(code.map { $0.map(String.init).joined(separator: " ") } ?? "").accessibilityIdentifier("handoverCode")
            }
            .frame(maxWidth: .infinity).padding(24).background(Theme.paper, in: .rect(cornerRadius: 12))
            Text(w("codeTell"))
        case .runDesk:
            Text(offer.handover?.locked == true ? w("locked") : w("settled"))
            Button(w("reissue")) { run(.reissueCode) }.buttonStyle(QuietButton())
            Button(w("release")) { run(.releaseClaim) }.buttonStyle(QuietButton())
        case .handover: handover(offer, w, f)
        case .receive:
            Text(w("receiptAsk")).font(.title2.weight(.semibold))
            ForEach(offer.travelling) { x in Fact(name: w("carried"), value: f.item(x.line) + f.separator + f.amount(x.line, offer.handover?.counts?[x.line.lineId])) }
            Button(w("received")) { run(.receive(true)) }.buttonStyle(MainButton()).accessibilityIdentifier("received")
            Button(w("refuse")) { run(.receive(false)) }.buttonStyle(QuietButton())
        }
        if offer.canWithdraw(me.role) { withdraw(w) }
    }

    private func isWhole(_ offer: Offer) -> Bool { offer.travelling.allSatisfy { counts[$0.id] == $0.most } }
    private func edit(_ w: Words) -> some View { Button(w("changeFacts")) { isEditing = true }.buttonStyle(QuietButton()) }
    private func travels(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        Fact(name: w("travels"), value: offer.travelling.map { f.item($0.line) + f.separator + f.amount($0.line, $0.most) }.joined(separator: "\n"))
    }
    private func countSteppers(_ offer: Offer, _ f: Formats, _ label: @escaping (LineFacts) -> String) -> some View {
        ForEach(offer.travelling) { x in
            let id = x.id
            Stepper(value: Binding(get: { counts[id] ?? x.most }, set: { counts[id] = $0; isDirty = true }), in: 0...max(0, x.most)) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(label(x.line)).font(.footnote).foregroundStyle(Theme.soft)
                    Text(f.number(counts[id] ?? x.most)).font(.title3.weight(.semibold)).monospacedDigit()
                }
            }
        }
    }
    @ViewBuilder private func withdraw(_ w: Words) -> some View {
        Button(w("withdraw"), role: .destructive) { isAsking = true }
            .frame(maxWidth: .infinity, minHeight: 44)
            .confirmationDialog(w("withdrawSure"), isPresented: $isAsking, titleVisibility: .visible) {
                Button(w("withdraw"), role: .destructive) { run(.cancel) }
                Button(w("keep"), role: .cancel) {}
            }
    }

    @ViewBuilder private func settle(_ offer: Offer, _ w: Words) -> some View {
        ForEach(offer.openWarnings) { warning in
            switch warning.code {
            case "possible_mould", "possible_spoilage":
                Text(w("mouldAsk"))
                Button(w("mouldNo")) { run(.resolveWarning(id: warning.id, finding: "not_present")) }.buttonStyle(QuietButton())
                Button(w("mouldYes")) { run(.resolveWarning(id: warning.id, finding: "confirmed")) }.buttonStyle(QuietButton())
            case "safety_fact_changed":
                Text(w("changedAsk"))
                Button(w("changedOk")) { run(.resolveWarning(id: warning.id, finding: "corrected")) }.buttonStyle(QuietButton())
            case "unsupported_evidence", "low_confidence":
                if let text = offer.says(warning) { Text(text) }
                Button(w("genericResolve")) { run(.resolveWarning(id: warning.id, finding: "corrected")) }.buttonStyle(QuietButton())
            default: EmptyView() // settled by correcting the facts
            }
        }
        if offer.ruleReport?.results.contains(where: { $0.reason == "date_quality_check" }) == true {
            Text(w("quality"))
            Button(w("qualityOk")) { inspect(offer, true) }.buttonStyle(QuietButton())
            Button(w("qualityBad")) { inspect(offer, false) }.buttonStyle(QuietButton())
        }
    }
    private func inspect(_ offer: Offer, _ ok: Bool) {
        run(.confirmFacts(offer.lines.map { var line = $0; line.qualityInspection = QualityInspection(ok: ok); return line }))
    }

    @ViewBuilder private func stateFacts(_ offer: Offer, _ me: Me, _ w: Words) -> some View {
        Text(offer.draftLines.isEmpty && offer.confirmedBy == nil ? w("byHand") : w("readback")).font(.title2.weight(.semibold))
        ForEach(offer.openWarnings) { warning in
            if let text = offer.says(warning) { Label(text, systemImage: "exclamationmark.triangle").font(.callout).foregroundStyle(Theme.hold) }
        }
        ForEach($form) { $line in
            FactsForm(model: model, line: $line, title: form.count > 1 ? w("line", model.formats.number((form.firstIndex { $0.id == line.id } ?? 0) + 1)) : nil,
                      isLabelUnread: offer.draftLines.first { $0.lineId == line.lineId }?.printedDate?.kind == "unreadable")
        }
        .onChange(of: form) { old, new in if !old.isEmpty && old != new { isDirty = true } }
        Button(w("confirm")) {
            // A quality check belongs to the facts it was made on, so changed facts need a new one.
            run(.confirmFacts(form.map { var line = $0; line.qualityInspection = nil; return line }))
        }
        .buttonStyle(MainButton())
        .accessibilityIdentifier("confirm")
        if offer.confirmedBy != nil || me.role == .dispatcher { Button(w("keep")) { Task { await show(offer); isEditing = false } }.buttonStyle(QuietButton()) }
        if offer.confirmedBy == nil && offer.canWithdraw(me.role) { withdraw(w) }
    }

    @ViewBuilder private func handover(_ offer: Offer, _ w: Words, _ f: Formats) -> some View {
        Text(w("handover")).font(.title2.weight(.semibold))
        VStack(alignment: .leading, spacing: 6) {
            Text(w("code")).font(.footnote).foregroundStyle(Theme.soft)
            TextField("", text: $typed)
                .font(.system(.largeTitle, design: .rounded).weight(.semibold)).monospacedDigit().kerning(8)
                .keyboardType(.numberPad).textContentType(.oneTimeCode)
                .environment(\.layoutDirection, .leftToRight)
                .padding(12).background(Theme.paper, in: .rect(cornerRadius: 10))
                .accessibilityLabel(w("code")).accessibilityIdentifier("code")
                .onChange(of: typed) { _, new in typed = String(new.filter(\.isNumber).prefix(4)); isDirty = isDirty || !typed.isEmpty }
            if let attempts = offer.handover?.attempts, attempts > 0 { Text(w("wrong", f.number(5 - attempts))).font(.callout).foregroundStyle(Theme.block) }
        }
        countSteppers(offer, f) { w("count", f.item($0)) }
        YesNo(w: w, question: w("torn"), value: $torn, id: "torn")
        YesNo(w: w, question: w("doorSpoil"), value: $spoiled, id: "doorSpoil")
        Button(w("handover")) {
            guard let torn, let spoiled else { model.error = w("answerBoth"); return }
            run(.handover(code: Formats.western(typed), counts: counts, spoiled: spoiled, torn: torn))
        }
        .buttonStyle(MainButton())
        .accessibilityIdentifier("handover")
        .disabled(typed.count != 4)
        Button(w("release")) { run(.releaseClaim) }.buttonStyle(QuietButton())
    }

    private func history(_ offer: Offer, _ w: Words) -> some View {
        DisclosureGroup(w("history")) {
            VStack(alignment: .leading, spacing: 10) {
                ForEach(offer.events, id: \.seq) { event in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(w.has("events.\(event.type)") ? w("events.\(event.type)") : event.type)
                        Text(w("who.\(event.actor.role?.rawValue ?? event.actor.kind)") + model.formats.separator + model.formats.at(event.at, now: model.now)).font(.footnote).foregroundStyle(Theme.soft)
                    }
                    .accessibilityElement(children: .combine)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 8)
        }
    }
}

/// Two buttons and no preset answer, so nobody confirms something they did not look at.
struct YesNo: View {
    let w: Words
    let question: String
    @Binding var value: Bool?
    /// Names the question for UI tests, in any language.
    var id = ""
    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(question)
            Picker(question, selection: $value) {
                Text(w("yes")).tag(Bool?.some(true))
                Text(w("no")).tag(Bool?.some(false))
            }
            .pickerStyle(.segmented)
            .labelsHidden()
            .accessibilityIdentifier(id)
        }
        .accessibilityElement(children: .contain)
    }
}

struct RulingView: View {
    let model: AppModel
    let offer: Offer
    var body: some View {
        if let report = offer.ruleReport {
            let w = model.words, says = offer.says?.results ?? []
            let findings = zip(report.results, says).filter { $0.0.outcome != .pass }
            let failed = Set(findings.map { $0.0.ruleId }), passed = Set(report.results.map(\.ruleId)).subtracting(failed)
            VStack(alignment: .leading, spacing: 12) {
                Label(w("decided.\(report.decision.rawValue)"), systemImage: Theme.symbol(report.decision)).font(.title2.weight(.semibold)).foregroundStyle(Theme.color(report.decision))
                ForEach(Array(findings.enumerated()), id: \.offset) { _, finding in
                    VStack(alignment: .leading, spacing: 2) {
                        Text(finding.1).fontWeight(.medium)
                        Text(w("ruleName", finding.0.ruleId, w("rule.\(finding.0.ruleId)"))).font(.footnote).foregroundStyle(Theme.soft)
                    }
                    .accessibilityElement(children: .combine)
                }
                DisclosureGroup(w("passed", model.formats.number(passed.count))) {
                    VStack(alignment: .leading, spacing: 6) {
                        ForEach(passed.sorted { $0.localizedStandardCompare($1) == .orderedAscending }, id: \.self) { Text("\($0) \(w("rule.\($0)"))").font(.callout) }
                    }
                    .frame(maxWidth: .infinity, alignment: .leading).padding(.top, 6)
                }
            }
        }
    }
}
#endif
