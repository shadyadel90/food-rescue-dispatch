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
        Step.WAIT -> Frame(o, actions = { out() }) { Crate(); Gap(24); Title(w("status.${o.status}")); Gap(8); Quiet(w(o.waitsFor())) }
        Step.OFFER_TO_STATE -> Frame(o, actions = { MainButton(w("state"), !busy, "state") { desk.edit() }; out() }) { Crate(); Gap(24); Title(w("waits.donor")); Gap(8); Quiet(w("stateHint")) }
        Step.CLOSED -> Frame(o) { Badge(if (o.status == Status.RECEIVED) Glyph.Check else Glyph.Block, o.status != Status.RECEIVED); Gap(24); Title(w("status.${o.status}")); if (w.has("over.${o.status}")) { Gap(8); Quiet(w("over.${o.status}")) } }
        Step.RESULT -> Frame(o, actions = { if (me.role == Role.donor && !o.status.isClosed) { if (o.status == Status.ON_HOLD) MainButton(w("changeFacts"), !busy, "edit") { desk.edit() } else QuietButton(w("changeFacts"), !busy, "edit") { desk.edit() } }; out() }) { Ruling(o); if (o.status == Status.IN_REVIEW) { Gap(8); Quiet(w("waits.dispatcher")) } }
        Step.COLLEAGUE -> Frame(o, actions = { out() }) { Ruling(o); Orders(o); Gap(16); Notice(w("needsColleague"), null) }
        Step.APPROVE -> Frame(o, actions = { MainButton(w("approve"), !busy, "approve") { does(Command.Approve) }; QuietButton(w("changeFacts"), !busy, "edit") { desk.edit() } }) {
            Ruling(o); Orders(o); Gap(24); Rows(travels(o) + listOf(w("dropoff") to f.at(place.dropoffAt, desk.now), w("closes") to f.closing(place.closes))) { (k, v) -> Fact(k, v) }; Gap(16); Small(w("approveHint"), Modifier.fillMaxWidth(), TextAlign.Center); out()
        }
        Step.SETTLE -> Settle(o, out)
        Step.ANSWER -> Frame(o, actions = { MainButton(w(if (o.travelling.all { st.door.counts[it.line.lineId] == it.most }) "accept" else "acceptPart"), !busy && st.door.counts.values.any { it > 0 }, "accept") { go { take() } }; QuietButton(w("decline"), !busy, "decline") { does(Command.Decline) } }) {
            Title(w("accepting")); Gap(8); Quiet(w("dropoff") + " " + f.at(place.dropoffAt, desk.now)); Gap(40); Counts(o) { f.item(it) }; Gap(24); Rows(o.travelling) { Fact(if (o.travelling.size > 1) f.item(it.line) else w("docket.allergens"), f.allergens(it.line)) }
        }
        Step.TAKE -> Frame(o, actions = { MainButton(w("claim"), !busy, "claim") { does(Command.Claim) } }) { Title(travels(o).joinToString("\n") { it.second }); Gap(8); Quiet(f.distance(place.meters)); Gap(32); Trip(o) }
        Step.SHOW_CODE -> Frame(o) { Title(w("codeWord")); Gap(8); Quiet(w("codeTell")); Gap(32); Code(st.code ?: "") }
        Step.RUN_DESK -> Frame(o, actions = { MainButton(w("reissue"), !busy, "reissue") { does(Command.ReissueCode) }; QuietButton(w("release"), !busy) { does(Command.ReleaseClaim) } }) { val locked = o.handover?.locked == true; Badge(if (locked) Glyph.Hold else Glyph.Check, locked); Gap(24); Title(w("status.${o.status}")); Gap(8); Quiet(w(if (locked) "locked" else "settled")) }
        Step.HANDOVER -> HandOver(o)
        Step.RECEIVE -> Frame(o, actions = { MainButton(w("received"), !busy, "received") { does(Command.Receive(true)) }; QuietButton(w("refuse"), !busy) { does(Command.Receive(false)) } }) { Crate(); Gap(24); Title(w("receiptAsk")); Gap(24); Rows(o.travelling) { Fact(w("carried"), f.named(it.line, o.handover?.counts?.get(it.line.lineId))) } }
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

@Composable private fun Ui.HandOver(o: Offer) {
    val d = st.door; val tries = o.handover?.attempts ?: 0; val wrong = tries > 0 && d.code.isEmpty(); val focus = LocalFocusManager.current
    Frame(o, actions = { MainButton(w("handover"), !st.busy && d.code.length == 4, "handover") { go { handOver() } }; QuietButton(w("release"), !st.busy) { go { run(Command.ReleaseClaim) } } }) {
        Title(w("code")); Gap(8); if (tries > 0) Txt(w("wrong", f.number(5 - tries)), Modifier.fillMaxWidth(), color = c.warn, align = TextAlign.Center); Gap(24)
        BasicTextField(d.code, { t -> val typed = Formats.western(t).filter { x -> x in '0'..'9' }.take(4); desk.door { it.copy(code = typed) }; if (typed.length == 4) focus.clearFocus() /* the keyboard goes, and the questions under it can be seen */ }, Modifier.semantics { contentDescription = w("code") }.testTag("typed"), singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword), cursorBrush = SolidColor(c.accent), decorationBox = { Code(d.code, wrong) })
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
    val rows = listOf(w("docket.from") to st.donor(o), w("docket.to") to st.receiver(o)) + o.shown.flatMap { l -> listOfNotNull(
        w("docket.items") to f.named(l), (w("docket.baked") to f.dayTime(l.bakedAt, desk.now)).takeIf { l.bakedAt != null }, l.keptAs?.let { k -> w("docket.kept") to w("keptAs.$k") + (l.tempC?.let { f.separator + f.degrees(it) } ?: "") }, w("docket.date") to f.printed(l), w("docket.allergens") to f.allergens(l),
        o.charity?.quantities?.get(l.lineId)?.takeIf { inked }?.let { n -> w(if (o.handover?.counts == null) "docket.accepted" else "docket.carried") to f.amount(l, o.handover?.counts?.get(l.lineId) ?: n) }) }
    Rows(rows) { (k, v) -> Fact(k, v, !inked && v == w("notKnown")) }
    if (o.events.isNotEmpty()) { Gap(8); QuietButton(w("history"), tag = "history") { history = !history }; if (history) Rows(o.events) { e -> Fact(if (w.has("events.${e.type}")) w("events.${e.type}") else e.type, w("who.${e.actor.role ?: e.actor.kind}") + f.separator + f.at(e.at, desk.now)) } }
}
