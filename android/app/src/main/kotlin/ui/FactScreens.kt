package app.stillwarm.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import app.stillwarm.core.*
import java.time.LocalDate
import java.time.LocalTime

private val food = Food.all

/** All the facts of an offer, to check before they count. Each row opens its question. */
@Composable fun Ui.Check(o: Offer, form: Form, withdraw: () -> Unit) = Screen(::back, w("back"), actions = {
    MainButton(w("confirm"), !st.busy, "confirm") { go { confirm() } }
    if (desk.canKeep()) QuietButton(w("keep"), !st.busy) { desk.stopEditing() } else if (st.me?.let { o.canWithdraw(it.role) } == true) QuietButton(w("withdraw"), !st.busy, "withdraw", withdraw)
}) {
    Title(w("checkTitle")); Gap(24)
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        if (st.stale) { Notice(w("changed"), null); QuietButton(w("show")) { go { load(o.id) } } }
        Notice(st.error, st.note); for (x in o.openWarnings) o.says(x)?.let { Notice(it.replaceFirstChar(Char::uppercase), null) }
        for ((i, l) in form.lines.withIndex()) { if (form.lines.size > 1) Small(w("line", f.number(i + 1))); Rows(form.all(food).filter { it.line == l.lineId }) { at -> Fact(f.label(at.ask), f.answer(form, at, desk.now), !form.isAnswered(at), "fact.${at.ask}") { desk.form { it.change(at) } } } }
    }
}

/** One question. Nothing is chosen beforehand, and "Not sure" keeps the fact unknown. */
@Composable fun Ui.Question(form: Form, at: At) {
    val l = form.line(at.line); val name = l.itemCode?.let { f.named(l) }; val canGoBack = form.single || form.lines.any { it.itemCode != null } || st.pages.isNotEmpty()
    fun answer(change: (LineFacts) -> LineFacts) = desk.form { it.answer(food, change) }
    val skip: @Composable () -> Unit = { QuietButton(w("notSure"), tag = "skip") { desk.form { it.skip(food) } } }
    @Composable fun page(middle: Boolean = false, next: (() -> Unit)? = null, ready: Boolean = true, buttons: @Composable ColumnScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) =
        Screen(if (canGoBack) ::back else null, w("back"), middle, if (form.single) null else form.progress(food), actions = { buttons(); if (next != null) MainButton(w("next"), ready, "next", next); skip() }) { if (middle) { Crate(120.dp); Gap(16) }; if (name != null && at.ask != Ask.ITEM && at.ask != Ask.COUNT) { Quiet(name); Gap(16) }; Title(f.question(at.ask)); Gap(32); content() }
    @Composable fun <T> choose(items: List<Pair<T, String>>, chosen: T?, pick: (T) -> Unit) = page { Rows(items) { (x, text) -> ChoiceRow(text, x == chosen, "pick.$x") { pick(x) } } }
    when (at.ask) {
        Ask.ITEM -> choose(food.items.keys.map { it to w("item.$it") }, l.itemCode) { code -> answer { it.copy(itemCode = code) } }
        Ask.KEPT -> choose(food.keptAs.map { it to w("keptAs.$it") }, l.keptAs) { k -> answer { it.copy(keptAs = k) } }
        Ask.FILLING -> choose(listOf("" to w("plain")) + food.fillings.map { it to w("filling.$it") }, l.fillings?.let { it.firstOrNull() ?: "" }) { k -> answer { it.copy(fillings = if (k.isEmpty()) emptyList() else listOf(k)) } }
        Ask.COUNT -> { var n by remember(at) { mutableStateOf(l.quantity) }; var unit by remember(at) { mutableStateOf(l.unit) }
            page(next = { answer { it.copy(quantity = n, unit = unit) } }, ready = n != null && n!! > 0 && unit != null) { if (name != null) { Quiet(f.item(l)); Gap(16) }; Stepper(n?.let(f::number) ?: "", { n = ((n ?: 0) + it).coerceAtLeast(0) }, w("less"), w("oneMore"), { n = Formats.wholeNumber(it) }, label = w("field.quantity")); Gap(32); Rows(food.units) { u -> ChoiceRow(w("unit.$u").replaceFirstChar(Char::uppercase), unit == u, "unit.$u") { unit = u } } } }
        Ask.OUT -> { var n by remember(at) { mutableStateOf(l.minutesOut) }; page(next = { answer { it.copy(minutesOut = n) } }, ready = n != null) { Stepper(n?.let(f::number) ?: "", { n = ((n ?: 0) + it * 5).coerceAtLeast(0) }, w("less"), w("oneMore"), { n = Formats.wholeNumber(it) }, label = w("field.minutesOut")); Gap(16); Quiet(w("outHint")) } }
        Ask.TEMP -> Temperature(l, at, ::page) { t, read -> answer { it.copy(tempC = t, tempAt = read) } }
        Ask.MADE -> Made(l, at, ::page) { made -> answer { it.copy(bakedAt = made) } }
        Ask.DATE -> LabelDate(form, l, at, ::page) { d -> if (d == null) desk.form { it.noDate(food) } else answer { it.copy(printedDate = d) } }
        Ask.ALLERGENS -> { var has by remember(at) { mutableStateOf(l.allergens) }; var unknown by remember(at) { mutableStateOf(l.allergenCheckExhausted) }; val bread = food.isBread(l)
            page(next = { answer { it.copy(allergens = if (unknown) null else has, allergenCheckExhausted = unknown) } }, ready = has != null || unknown) {
                val rows = food.allergens[st.me?.country] ?: food.allergens.getValue("GB")
                Card { rows.forEachIndexed { i, a -> if (i > 0) Rule(); CheckRow(w("allergen.$a"), has?.contains(a) == true, "allergen.$a") { val now = has.orEmpty(); has = (if (a in now) now - a else now + a).ifEmpty { null }; unknown = false } } }
                Gap(16); Card { if (!bread) { CheckRow(w("noneOfThese"), has?.isEmpty() == true, "allergen.none") { has = if (has?.isEmpty() == true) null else emptyList(); unknown = false }; Rule() }; CheckRow(w("dontKnow"), unknown, "allergen.unknown") { unknown = !unknown; if (unknown) has = null } }
            } }
        else -> { val now = when (at.ask) { Ask.FRIDGE -> l.needsChilling; Ask.WRAPPED -> l.packaged; Ask.TORN -> l.packagingDamaged; Ask.ALONE -> l.leftUnattended; Ask.SERVED -> l.servedBefore; Ask.HOME -> l.homeMade; else -> l.spoilage?.isNotEmpty() }
            page(middle = true, buttons = { TwoWays(w("yes"), w("no"), now, "answer") { yes -> desk.form { it.yesNo(food, yes) } } }) {} }
    }
}
private typealias Frame = @Composable (Boolean, (() -> Unit)?, Boolean, @Composable ColumnScope.() -> Unit, @Composable ColumnScope.() -> Unit) -> Unit

/** The donor reads a thermometer. The screen never proposes a number. */
@Composable private fun Ui.Temperature(l: LineFacts, at: At, page: Frame, done: (Double, String) -> Unit) {
    var text by remember(at) { mutableStateOf(l.tempC?.let { f.degrees(it).removeSuffix(w("celsius")) } ?: "") }; var read by remember(at) { mutableStateOf(l.tempAt) }; val now = remember(at) { desk.now }; val t = Formats.temperature(text)
    // A number keyboard has no minus on many phones, and frozen food needs one.
    page(false, { done(t!!, read!!) }, t != null && read != null, {}) {
        Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp, Alignment.CenterHorizontally), Alignment.CenterVertically) {
            if (l.keptAs != "hot") Box(Modifier.width(52.dp)) { Row { SoftButton("−", "minus", text.startsWith('-')) { text = if (text.startsWith('-')) text.drop(1) else "-$text" } } }
            val style = Type.Number.style(align = TextAlign.Center)
            BasicTextField(text, { text = it.take(6) }, Modifier.width(160.dp).semantics { contentDescription = w("field.tempC") }.testTag("temp"), textStyle = style, singleLine = true, cursorBrush = SolidColor(c.accent), keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal), decorationBox = { inner -> Box(Modifier.fillMaxWidth(), Alignment.Center) { if (text.isEmpty()) BasicText("–", style = style.copy(color = c.quiet)); inner() } })
            Txt(w("celsius"), type = Type.Title, color = c.quiet)
        }
        Gap(32); Small(w("readWhen"), Modifier.fillMaxWidth()); Gap(8)
        val times = listOfNotNull(l.tempAt?.let { it to f.dayTime(it, now) }) + listOf(0L, 15, 30, 60, 120, 240).map { m -> Formats.iso(now.minusSeconds(m * 60)).let { it to if (m == 0L) w("justNow") else f.at(it, now) } }
        Rows(times) { (iso, name) -> ChoiceRow(name, read == iso, "read.${times.indexOfFirst { it.first == iso }}") { read = iso } }
    }
}
@Composable private fun Ui.Made(l: LineFacts, at: At, page: Frame, done: (String) -> Unit) {
    val here = desk.now.atZone(f.zone); val was = l.bakedAt?.let(f::local); var daysAgo by remember(at) { mutableStateOf(l.bakedAt?.let { f.daysAgo(it, desk.now) }) }; var time by remember(at) { mutableStateOf(was?.toLocalTime()) }
    page(false, { done(Formats.iso(here.toLocalDate().minusDays(daysAgo!!).atTime(time!!).atZone(f.zone).toInstant())) }, daysAgo != null && time != null, {}) {
        // Food from before yesterday keeps its own day. It is never shown as fresher than somebody said.
        TwoWays(w("today"), w("yesterday"), daysAgo?.takeIf { it < 2 }?.let { it == 0L }, "day") { daysAgo = if (it) 0 else 1 }
        daysAgo?.takeIf { it > 1 }?.let { Gap(12); Quiet(f.plainDate(here.toLocalDate().minusDays(it).toString())) }; Gap(40)
        fun step(by: Int) { val t = time; time = if (t == null) LocalTime.of(here.hour, if (here.minute >= 30) 30 else 0) else t.plusMinutes(by * 30L) }
        Stepper(time?.let(f::time) ?: "", ::step, w("less"), w("oneMore"), label = w("field.bakedAt"), tag = "time", number = false)
    }
}
/** The donor copies the label. "No date" is an answer too, and sends the food to a dispatcher. */
@Composable private fun Ui.LabelDate(form: Form, l: LineFacts, at: At, page: Frame, done: (PrintedDate?) -> Unit) {
    val unread = form.drafts.find { it.lineId == l.lineId }?.printedDate?.kind == "unreadable"; var kind by remember(at) { mutableStateOf(l.printedDate?.takeIf { it.date != null }?.kind ?: if (form.isAnswered(at)) "none" else null) }; var day by remember(at) { mutableStateOf(l.printedDate?.date?.let(LocalDate::parse)) }
    page(false, { done(if (kind == "none") null else PrintedDate(kind!!, day.toString())) }, kind == "none" || (kind != null && day != null), {}) {
        Rows(listOf("use_by", "best_before", "unspecified") + if (unread) emptyList() else listOf("none")) { k -> ChoiceRow(if (k == "none") w("noLabel") else w("dates.$k"), kind == k, "label.$k") { kind = k } }
        if (kind != null && kind != "none") { Gap(32); Small(w("labelDay"), Modifier.fillMaxWidth(), TextAlign.Center); Gap(8); Stepper(day?.let { f.plainDate(it.toString()) } ?: "", { by -> day = day?.plusDays(by.toLong()) ?: desk.now.atZone(f.zone).toLocalDate() }, w("less"), w("oneMore"), label = w("labelDay"), tag = "date", number = false) }
    }
}
