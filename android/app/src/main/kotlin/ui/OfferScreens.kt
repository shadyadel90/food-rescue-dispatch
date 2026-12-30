package app.stillwarm.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import app.stillwarm.core.*

/** One offer: what this person can do with it now, one thing on the screen, and the docket under it. */
@Composable fun Ui.OneOffer() {
    val o = st.offer; val me = st.me
    if (o == null || me == null) { Screen(::back, w("back"), middle = true, actions = { if (st.error != null) MainButton(w("retry")) { (st.pages.lastOrNull() as? app.stillwarm.core.Page.One)?.let { p -> go { load(p.id) } } } }) { if (st.error != null) { Badge(Glyph.Warn, true); Gap(24); Title(st.error!!) } else Spinner() }; return }
    val form = st.form
    if (form?.at != null) { Question(form, form.at!!); return }
    var sure by remember(o.id, o.status) { mutableStateOf(false) }
    Box {
        if (form != null) Check(o, form) { sure = true } else At(o, me) { sure = true }
        if (sure) Sure(w("withdrawSure"), w("keep"), w("withdraw"), { sure = false }) { sure = false; go { run(Command.Cancel) } }
    }
}

@Composable private fun Ui.Stale() { if (st.stale) { Notice(w("changed"), null); QuietButton(w("show")) { go { load(st.offer!!.id) } } } }
@Composable private fun Ui.Top(o: Offer) { Stale(); Notice(st.error, st.note); if (st.error != null || st.note != null) Gap(24) }

/** The page of one offer. The action is always in the same place, and the docket is always below. */
@Composable private fun Ui.Frame(o: Offer, middle: Boolean = false, actions: @Composable ColumnScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) = Screen(::back, w("back"), middle = middle, actions = actions) { Top(o); content(); Gap(40); Docket(o) }

@Composable private fun Ui.At(o: Offer, me: Me, withdraw: () -> Unit) {
    val place = st.place(o); val busy = st.busy; val out: @Composable () -> Unit = { if (o.canWithdraw(me.role)) QuietButton(w("withdraw"), !busy, "withdraw", withdraw) }
    fun does(c: Command) = go { run(c) }
    when (o.step(me)) {
        Step.STATE_FACTS -> Frame(o, actions = { MainButton(w("changeFacts"), !busy) { desk.edit() }; out() }) { Badge(Glyph.Hold, false); Gap(24); Title(w("byHand")) }
        Step.WAIT -> Frame(o, actions = { out() }) { Crate(); Gap(24); Title(w("status.${o.status}")); Gap(8); Quiet(if (me.role == Role.volunteer && o.status == Status.PICKED_UP && o.arrival == null && o.arrivalCode?.locked == true) w("arrival.lockedVolunteer") else waitText(o)); Came(o) }
        Step.OFFER_TO_STATE -> Frame(o, actions = { MainButton(w("state"), !busy, "state") { desk.edit() }; out() }) { Crate(); Gap(24); Title(w("waits.donor")); Gap(8); Quiet(w("stateHint")) }
        Step.CLOSED -> Frame(o) { Badge(if (o.status == Status.RECEIVED) Glyph.Check else Glyph.Block, o.status != Status.RECEIVED); Gap(24); Title(w("status.${o.status}")); val ended = o.closure
            if (ended != null) { Gap(8); Quiet(w("closing.ended")); Quiet(w("closing.reasons.${ended.reason}")) } else if (w.has("over.${o.status}")) { Gap(8); Quiet(w("over.${o.status}")) }; Came(o) }
        Step.RESULT -> Frame(o, actions = { if (me.role == Role.donor && !o.status.isClosed) { if (o.status == Status.ON_HOLD) MainButton(w("changeFacts"), !busy, "edit") { desk.edit() } else QuietButton(w("changeFacts"), !busy, "edit") { desk.edit() } }; out() }) { Ruling(o); if (o.status == Status.IN_REVIEW) { Gap(8); Quiet(w("waits.dispatcher")) } }
        Step.COLLEAGUE -> Frame(o, actions = { out() }) { Ruling(o); Orders(o); Gap(16); Notice(w("needsColleague"), null) }
        Step.APPROVE -> Frame(o, actions = { MainButton(w("approve"), !busy, "approve") { does(Command.Approve) }; QuietButton(w("changeFacts"), !busy, "edit") { desk.edit() } }) {
            Ruling(o); Orders(o); Gap(24); Rows(travels(o) + listOf(w("dropoff") to f.at(place.dropoffAt, desk.now), w("closes") to f.closing(place.closes))) { (k, v) -> Fact(k, v) }; Gap(16); Small(w("approveHint"), Modifier.fillMaxWidth(), TextAlign.Center); out()
        }
        Step.SETTLE -> Settle(o, out)
        Step.ANSWER -> Frame(o, actions = { MainButton(w(if (o.travelling.all { st.door.counts[it.line.lineId] == it.most }) "accept" else "acceptPart"), !busy && st.door.counts.values.any { it > 0 }, "accept") { go { take() } }; QuietButton(w("decline"), !busy, "decline") { does(Command.Decline) } }) {
            Title(w("accepting")); Gap(8); Quiet(w("dropoff") + " " + f.at(place.dropoffAt, desk.now)); val until = o.answerBy; if (until != null) { Gap(8); Quiet(w("places.answerBy", f.at(until, desk.now))) }; Gap(40); Counts(o) { f.item(it) }; Gap(24); Rows(o.travelling) { Fact(if (o.travelling.size > 1) f.item(it.line) else w("docket.allergens"), f.allergens(it.line)) }
        }
        Step.TAKE -> Frame(o, actions = { MainButton(w("claim"), !busy, "claim") { does(Command.Claim) } }) { Title(travels(o).joinToString("\n") { it.second }); Gap(8); Quiet(f.distance(place.meters)); Gap(32); Trip(o) }
        Step.SHOW_CODE -> Frame(o) { Title(w("codeWord")); Gap(8); Quiet(w("codeTell")); Gap(32); Code(st.code ?: "") }
        Step.RUN_DESK -> Frame(o, actions = { MainButton(w("reissue"), !busy, "reissue") { does(Command.ReissueCode) }; QuietButton(w("release"), !busy) { does(Command.ReleaseClaim) } }) { val locked = o.handover?.locked == true; Badge(if (locked) Glyph.Hold else Glyph.Check, locked); Gap(24); Title(w("status.${o.status}")); Gap(8); Quiet(w(if (locked) "locked" else "settled")) }
        Step.HANDOVER -> HandOver(o)
        Step.ARRIVE -> Arrive(o)
        Step.SHOW_ARRIVAL -> if (st.sign.alone) Sign(o) else Frame(o, actions = { QuietButton(w("arrival.alone"), !busy, "alone") { desk.alone(true) } }) {
            Title(w("arrival.codeTitle")); Gap(8); if (o.arrivalCode?.locked == true) Quiet(w("locked")) else { Quiet(w("arrival.codeTell")); Gap(32); Code(st.code ?: "") }
        }
        Step.ARRIVAL_DESK -> Frame(o, actions = { QuietButton(w("arrival.newCode"), !busy, "reissueArrival") { does(Command.ReissueArrivalCode) } }) { val locked = o.arrivalCode?.locked == true
            if (locked) Badge(Glyph.Hold, true) else Crate(); Gap(24); Title(w("status.${o.status}")); Gap(8); Quiet(if (locked) w("arrival.lockedDesk") else waitText(o))
        }
        Step.END_RUN -> EndRun(o)
        Step.RECEIVE -> Sign(o)
    }
}
/** What the offer waits for, with the name of the place in it where there is one. */
private fun Ui.waitText(o: Offer): String {
    val from = st.donor(o); val to = st.receiver(o)
    return when (val key = o.waitsFor()) {
        "waits.donor" -> if (from.isEmpty()) w(key) else w("named.donor", from)
        "waits.charity" -> if (to.isEmpty()) w(key) else w("named.charity", to)
        "travelling" -> if (to.isEmpty()) w(key) else w("named.travelling", to)
        "arrived" -> if (to.isEmpty()) w(key) else w("named.arrived", to)
        else -> w(key)
    }
}
private fun Ui.travels(o: Offer) = o.travelling.map { w("travels") to f.named(it.line, it.most) }

@Composable private fun Ui.Trip(o: Offer) { val p = st.place(o); Card { Row(Modifier.padding(vertical = 24.dp), Arrangement.spacedBy(16.dp)) {
    Column(Modifier.height(88.dp).padding(vertical = 8.dp).clearAndSetSemantics {}, horizontalAlignment = Alignment.CenterHorizontally) { Box(Modifier.size(10.dp).clip(CircleShape).background(c.accent)); Box(Modifier.width(1.5.dp).weight(1f).background(c.line)); Box(Modifier.size(10.dp).clip(CircleShape).background(c.quiet)) }
    Column(Modifier.weight(1f).heightIn(min = 88.dp), Arrangement.SpaceBetween) { for ((name, at) in listOf(st.donor(o) to p.pickupAt, st.receiver(o) to p.dropoffAt)) Row(Modifier.fillMaxWidth().semantics(true) {}, Arrangement.spacedBy(12.dp)) { Txt(name, Modifier.weight(1f), Type.Row); Txt(f.at(at, desk.now), type = Type.Row, color = c.quiet) } }
} } }

/** One digit to a square. It still reads as one number, from left to right in both languages. */
@Composable private fun Ui.Code(code: String, warn: Boolean = false) = CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) { Row(Modifier.fillMaxWidth().semantics { contentDescription = code.toList().joinToString(" ") }.testTag("code"), Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally)) {
    for (i in 0 until 4) Box(Modifier.size(64.dp).clip(RoundedCornerShape(7.dp)).background(if (warn) c.warnFill else c.card).clearAndSetSemantics {}, Alignment.Center) { Txt(code.getOrNull(i)?.let { f.digits(it.toString()) } ?: "", type = Type.Title, color = if (warn) c.warn else c.text) } } }

@Composable private fun Ui.Counts(o: Offer, label: (LineFacts) -> String) = Column(verticalArrangement = Arrangement.spacedBy(24.dp)) { for (x in o.travelling) { val id = x.line.lineId; val now = st.door.counts[id]
    fun put(n: Int) = desk.door { it.copy(counts = it.counts + (id to n.coerceIn(0, x.most))) }
    Column(horizontalAlignment = Alignment.CenterHorizontally) { Quiet(label(x.line)); Gap(8); Stepper(now?.let(f::number) ?: "", { put((now ?: x.most) + it) }, w("less"), w("oneMore"), { t -> put(Formats.wholeNumber(t) ?: 0) }, "count.$id", label(x.line)) } } }

/** Four digits that somebody at the door reads out. */
@Composable private fun Ui.CodeField(code: String, wrong: Boolean, label: String, tag: String) { val focus = LocalFocusManager.current
    BasicTextField(code, { t -> val typed = Formats.western(t).filter { x -> x in '0'..'9' }.take(4); desk.door { it.copy(code = typed) }; if (typed.length == 4) focus.clearFocus() /* the keyboard goes, and the questions under it can be seen */ }, Modifier.semantics { contentDescription = label }.testTag(tag), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword), cursorBrush = SolidColor(c.accent), decorationBox = { Code(code, wrong) })
}
/** The volunteer types the code of the destination. That moment is the arrival. */
@Composable private fun Ui.Arrive(o: Offer) {
    val code = st.door.code; val tries = o.arrivalCode?.attempts ?: 0; val label = w("named.code", st.receiver(o)); val told = o.told
    Frame(o, actions = { MainButton(w("arrival.arrive"), !st.busy && code.length == 4, "arrive") { go { arrive() } } }) {
        Title(w("arrival.atDoor")); Gap(8); Quiet(w("named.arriveHint", st.receiver(o))); if (told != null) { Gap(16); Notice(null, w("practice.told.destination", told)) }
        Gap(8); if (tries > 0) Txt(w("wrong", f.number(5 - tries)), Modifier.fillMaxWidth(), color = c.warn, align = TextAlign.Center); Gap(24); CodeField(code, tries > 0 && code.isEmpty(), label, "arrivalTyped")
    }
}
/** The destination signs: a count for each item, and a reason for the rest. Food that came too late has no count, so there is nothing to press past. */
@Composable private fun Ui.Sign(o: Offer) {
    val s = st.sign; val busy = st.busy; val came = o.arrival; val results = o.late(s); val late = results.mapNotNull { it.lineId }.toSet(); val fine = o.carried.filter { it.line.lineId !in late }
    Frame(o, actions = {
        if (s.refusing) MainButton(w("arrival.keep"), !busy, "keep") { desk.sign { it.copy(refusing = false) } }
        else if (fine.isEmpty()) MainButton(w("arrival.lateAll"), !busy, "lateAll") { go { receive(false) } }
        else { MainButton(w("received"), !busy, "received") { go { receive(true) } }; QuietButton(w("refuse"), !busy, "refuse") { desk.sign { it.copy(refusing = true) } } }
        if (came == null && o.arrivalCode != null && !s.refusing) QuietButton(w("arrival.back"), !busy, "aloneStop") { desk.alone(false) }
    }) {
        if (s.refusing) { Title(w("arrival.refuseAll")); Gap(24); Rows(REFUSE_REASONS) { k -> LinkRow(w("arrival.reasons.$k"), tag = "refuse.$k", arrow = false) { go { receive(false, k) } } } }
        else {
            Title(w("receiptAsk")); Gap(24)
            if (came != null) Quiet(w("arrival.at.code", f.at(came.at, desk.now)))
            else {
                Txt(w("arrival.when"), Modifier.fillMaxWidth(), align = TextAlign.Center); Gap(12)
                Stepper(s.arrivedAt?.let { f.at(it, desk.now) } ?: "", { by -> desk.sign { it.copy(arrivedAt = o.stepArrival(it.arrivedAt, by, desk.now), late = emptyList()) } }, w("less"), w("oneMore"), label = w("arrival.when"), tag = "arrived", number = false); Gap(8)
                Small(w("arrival.whenHint"), Modifier.fillMaxWidth(), TextAlign.Center)
            }
            Late(o, results)
            for (x in fine) {
                val id = x.line.lineId; val n = s.counts[id] ?: x.most
                fun put(to: Int) = desk.sign { it.copy(counts = it.counts + (id to to.coerceIn(0, x.most))) }
                Gap(40); Quiet(w("arrival.take", f.item(x.line))); Gap(8); Stepper(f.number(n), { by -> put(n + by) }, w("less"), w("oneMore"), { t -> put(Formats.wholeNumber(t) ?: 0) }, "rec.$id", f.item(x.line)); Gap(8); Quiet(f.amount(x.line, x.most))
                if (n < x.most) { Gap(24); Txt(w("arrival.why"), Modifier.fillMaxWidth(), align = TextAlign.Center); Gap(12); Rows(REFUSE_REASONS) { k -> ChoiceRow(w("arrival.reasons.$k"), s.why[id] == k, "why.$id.$k") { desk.sign { it.copy(why = it.why + (id to k)) } } } }
            }
        }
    }
}
/** What the arrival check stopped. */
@Composable private fun Ui.Late(o: Offer, results: List<Offer.Report.Result>) {
    if (results.isEmpty()) return
    Gap(24); Rows(results) { r -> Column(Modifier.fillMaxWidth().semantics(true) {}.padding(vertical = 16.dp)) { Txt(o.lines.find { it.lineId == r.lineId }?.let(f::item) ?: "", type = Type.Row); Small(w("arrival.reasons.rules") + f.separator + w("ruleName", r.ruleId, w("rule.${r.ruleId}"))) } }
    Gap(12); Notice(w("arrival.late"), null)
}
/** When the food came, and what became of each item. Nothing for a run from before the arrival check. */
@Composable private fun Ui.Came(o: Offer) {
    val a = o.arrival ?: return; val at = f.at(a.at, desk.now); val got = o.receipt?.lines
    Gap(8); Quiet(when (a.how) { "code" -> w("arrival.at.code", at); "stated" -> w("named.stated", st.receiver(o), at); else -> w("named.signed", st.receiver(o), at) })
    if (got == null) { if (a.report.results.isEmpty()) Quiet(w("arrival.inTime")) else Late(o, a.report.results); return }
    Gap(24); Rows(o.carried.filter { it.line.lineId in got }) { x ->
        val l = got.getValue(x.line.lineId); val why = l.reason?.let { f.separator + f.low(w("arrival.reasons.$it")) } ?: ""
        val parts = listOfNotNull(if (l.received > 0) w("arrival.received") + ": " + f.amount(x.line, l.received) else null, if (l.refused > 0) w("arrival.refused") + ": " + f.amount(x.line, l.refused) + why else null)
        Fact(f.item(x.line), parts.joinToString("\n"), l.refused > 0)
    }
}
/** Nobody signed in time. A dispatcher may end the run, and it never counts as received. */
@Composable private fun Ui.EndRun(o: Offer) {
    var asking by remember(o.id) { mutableStateOf(false) }; val busy = st.busy
    Frame(o, actions = {
        if (asking) MainButton(w("closing.keep"), !busy, "keep") { asking = false }
        else { QuietButton(w("closing.end"), !busy, "endRun") { asking = true }; if (o.arrival == null) QuietButton(w("arrival.newCode"), !busy, "reissueArrival") { go { run(Command.ReissueArrivalCode) } } }
    }) {
        Badge(Glyph.Hold, true); Gap(24)
        if (asking) { Title(w("closing.end")); Gap(8); Quiet(w("closing.sure")); Gap(24); Rows(CLOSE_REASONS) { k -> LinkRow(w("closing.reasons.$k"), tag = "end.$k", arrow = false) { if (!busy) go { run(Command.CloseUnconfirmed(k)) } } } }
        else { Title(w("status.${o.status}")); Gap(8); Quiet(w("closing.overdue")); Came(o) }
    }
}

@Composable private fun Ui.HandOver(o: Offer) {
    val d = st.door; val tries = o.handover?.attempts ?: 0; val wrong = tries > 0 && d.code.isEmpty(); val told = o.told; val from = st.donor(o); val label = if (from.isEmpty()) w("code") else w("named.code", from)
    Frame(o, actions = { MainButton(w("handover"), !st.busy && d.code.length == 4, "handover") { go { handOver() } }; QuietButton(w("release"), !st.busy) { go { run(Command.ReleaseClaim) } } }) {
        Title(label); Gap(8); if (told != null) { Notice(null, w("practice.told.source", told)); Gap(8) }; if (tries > 0) Txt(w("wrong", f.number(5 - tries)), Modifier.fillMaxWidth(), color = c.warn, align = TextAlign.Center); Gap(24)
        CodeField(d.code, wrong, label, "typed")
        Gap(40); Counts(o) { w("count", f.item(it)) }; Gap(40)
        Txt(w("torn"), Modifier.fillMaxWidth(), align = TextAlign.Center); Gap(12); TwoWays(w("yes"), w("no"), d.torn, "torn") { x -> desk.door { it.copy(torn = x) } }; Gap(24)
        Txt(w("doorSpoil"), Modifier.fillMaxWidth(), align = TextAlign.Center); Gap(12); TwoWays(w("yes"), w("no"), d.spoiled, "spoiled") { x -> desk.door { it.copy(spoiled = x) } }
    }
}

/** What the fixed rules said. The sentences come from the server. */
@Composable private fun Ui.Ruling(o: Offer) {
    val r = o.ruleReport ?: return; val says = o.says?.results.orEmpty(); var all by remember { mutableStateOf(false) }
    val found = r.results.mapIndexed { i, x -> x to (says.getOrNull(i) ?: w("rule.${x.ruleId}")) }.filter { it.first.outcome != Outcome.PASS }; val failed = found.map { it.first.ruleId }.toSet(); val passed = r.results.map { it.ruleId }.distinct() - failed
    if (r.decision == Decision.ALLOW) Crate() else Badge(if (r.decision == Decision.HOLD) Glyph.Hold else Glyph.Block, true)
    Gap(24); Title(w("decided.${r.decision}")); Gap(8); Quiet(if (found.isEmpty()) w("allGood") else w("explain.${r.decision}"))
    if (found.isNotEmpty()) { Gap(24); Rows(found) { (x, text) -> Column(Modifier.fillMaxWidth().semantics(true) {}.padding(vertical = 16.dp)) { Txt(text, type = Type.Row); Small(w("ruleName", x.ruleId, w("rule.${x.ruleId}")) + (if (o.lines.size > 1) o.lines.find { it.lineId == x.lineId }?.let { f.separator + f.item(it) } ?: "" else "")) } } }
    if (o.lines.size > 1) { Gap(16); Rows(r.lines) { x -> Fact(o.lines.find { it.lineId == x.lineId }?.let(f::item) ?: "", w("lineOut.${x.decision}"), x.decision != Decision.ALLOW) } }
    Gap(8); QuietButton(w("passed", f.number(passed.size))) { all = !all }; if (all) Rows(passed) { Box(Modifier.heightIn(min = 48.dp).padding(vertical = 12.dp)) { Txt(w("rule.$it"), type = Type.Row) } }
}

@Composable private fun Ui.Orders(o: Offer) { if (o.orders.isNotEmpty()) { Gap(24); Notice(w("flagged"), null); Gap(8); Txt(o.orders.joinToString(" "), Modifier.fillMaxWidth()); Gap(8); Small(w("flaggedNote"), Modifier.fillMaxWidth()) } }

/** A dispatcher settles one doubt at a time. */
@Composable private fun Ui.Settle(o: Offer, out: @Composable () -> Unit) {
    val busy = st.busy; val doubt = o.openWarnings.firstOrNull { it.code in setOf("possible_mould", "possible_spoilage", "safety_fact_changed", "unsupported_evidence", "low_confidence") }; val look = o.toReview().firstOrNull { st.looks[it.line.lineId] == null }
    fun settle(finding: String) = go { run(Command.ResolveWarning(doubt!!.id, finding)) }
    Frame(o, actions = {
        when { doubt != null && doubt.code.startsWith("possible") -> TwoWays(w("mouldYes"), w("mouldNo"), tag = "mould", enabled = !busy) { settle(if (it) "confirmed" else "not_present") }
            doubt != null -> MainButton(w(if (doubt.code == "safety_fact_changed") "changedOk" else "genericResolve"), !busy, "settle") { settle("corrected") }
            look != null -> { MainButton(w(if (look.food) "reviewOk" else "qualityOk"), !busy, "review") { go { look(look.line.lineId, true) } }; QuietButton(w(if (look.food) "reviewNo" else "qualityBad"), !busy, "reviewNo") { go { look(look.line.lineId, false) } } }
            else -> MainButton(w("changeFacts"), !busy, "edit") { desk.edit() } }
        if (doubt != null || look != null) QuietButton(w("changeFacts"), !busy, "edit") { desk.edit() } else out()
    }) { Ruling(o); Orders(o); val ask = when { doubt == null && look == null -> null; doubt == null -> listOfNotNull(if (o.toReview().size > 1) w("reviewLine", f.item(look!!.line)) else null, if (look!!.date) w("quality") else null, if (look.food) w("reviewAsk") else null).joinToString(" "); doubt.code.startsWith("possible") -> w("mouldAsk"); doubt.code == "safety_fact_changed" -> w("changedAsk"); else -> o.says(doubt) }
        if (ask != null) { Gap(24); Txt(ask, Modifier.fillMaxWidth(), align = TextAlign.Center) } }
}

/** The one record of the run. Quiet values are the reader's proposal, dark ones a person's word. */
@Composable private fun Ui.Docket(o: Offer) {
    val inked = o.confirmedBy != null; var history by remember { mutableStateOf(false) }
    Small(w("docket.title"), Modifier.fillMaxWidth()); Gap(8)
    val rows = listOf(w("docket.from") to st.donor(o), w("docket.to") to st.receiver(o).ifEmpty { w("places.notYet") }) + o.shown.flatMap { l -> listOfNotNull(
        w("docket.items") to f.named(l), (w("docket.baked") to f.dayTime(l.bakedAt, desk.now)).takeIf { l.bakedAt != null }, l.keptAs?.let { k -> w("docket.kept") to w("keptAs.$k") + (l.tempC?.let { f.separator + f.degrees(it) } ?: "") }, w("docket.date") to f.printed(l), w("docket.allergens") to f.allergens(l),
        o.charity?.quantities?.get(l.lineId)?.takeIf { inked }?.let { n -> w(if (o.handover?.counts == null) "docket.accepted" else "docket.carried") to f.amount(l, o.handover?.counts?.get(l.lineId) ?: n) }) }
    Rows(rows) { (k, v) -> Fact(k, v, !inked && v == w("notKnown")) }
    if (o.events.isNotEmpty()) { Gap(8); QuietButton(w("history"), tag = "history") { history = !history }; if (history) Rows(o.events) { e -> Fact(if (w.has("events.${e.type}")) w("events.${e.type}") else e.type, w("who.${e.actor.role ?: e.actor.kind}") + f.separator + f.at(e.at, desk.now)) } }
}
