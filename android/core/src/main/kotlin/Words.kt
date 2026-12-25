package app.stillwarm.core

import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.serializer

/** Every word on the screens. The file is made from the words of the web app, so nothing is translated twice. */
class Words(val lang: Lang) {
    private val table: Map<String, String> = all.getValue(lang.name)
    val isRightToLeft get() = lang == Lang.ar
    fun has(key: String) = key in table
    /** `{1}` and `{2}` in a text are filled in order. */
    operator fun invoke(key: String, vararg values: String): String = values.foldIndexed(table[key] ?: key) { i, text, v -> text.replace("{${i + 1}}", v) }
    companion object {
        val all: Map<String, Map<String, String>> by lazy { json.decodeFromString(MapSerializer(String.serializer(), MapSerializer(String.serializer(), String.serializer())), resource("words.json")) }
    }
}

/** Numbers, times and amounts, by the language of the person and the clock of the city. */
class Formats(val w: Words, zone: String, private val country: String) {
    val zone: ZoneId = runCatching { ZoneId.of(zone) }.getOrDefault(ZoneId.of("UTC"))
    private val arabic = w.lang == Lang.ar
    val locale: Locale = Locale.forLanguageTag(if (arabic) "ar-EG" else if (country == "US") "en-US" else "en-GB")
    private val clock = DateTimeFormatter.ofPattern(if (arabic || country == "US") "h:mm a" else "HH:mm", locale)
    private val date = DateTimeFormatter.ofPattern(if (country == "US" && !arabic) "MMMM d, uuuu" else "d MMMM uuuu", locale)
    val separator = if (arabic) "، " else ", "

    fun digits(s: String) = if (arabic) s.map { if (it in '0'..'9') '٠' + (it - '0') else it }.joinToString("") else western(s)
    fun number(n: Int) = digits(n.toString())
    fun degrees(c: Double) = digits(if (c % 1.0 == 0.0) c.toInt().toString() else c.toString()) + w("celsius")
    fun local(iso: String): ZonedDateTime? = runCatching { Instant.parse(iso).atZone(zone) }.getOrNull()
    fun time(at: ZonedDateTime) = digits(clock.format(at))
    fun time(t: LocalTime) = digits(clock.format(t))
    /** How many days ago it was, on the calendar of the city. Null for a time that has not come. */
    fun daysAgo(iso: String, now: Instant): Long? = local(iso)?.let { ChronoUnit.DAYS.between(it.toLocalDate(), now.atZone(zone).toLocalDate()) }?.takeIf { it >= 0 }
    fun plainDate(day: String) = runCatching { digits(date.format(LocalDate.parse(day))) }.getOrDefault(day)
    fun day(at: ZonedDateTime, now: Instant): String = when (at.toLocalDate()) { now.atZone(zone).toLocalDate() -> w("today"); now.atZone(zone).toLocalDate().minusDays(1) -> w("yesterday"); else -> digits(date.format(at)) }
    fun dayTime(iso: String?, now: Instant): String = iso?.let(::local)?.let { day(it, now) + separator + time(it) } ?: w("notKnown")
    /** Names the day when it is not today, so a late clock is never taken for an early one. */
    fun at(iso: String, now: Instant): String { val t = local(iso) ?: return w("notKnown"); return if (t.toLocalDate() == now.atZone(zone).toLocalDate()) time(t) else dayTime(iso, now) }
    /** The charity's closing time comes as "20:30" on the clock of its own city. */
    fun closing(text: String?): String = runCatching { time(LocalTime.parse(text!!)) }.getOrDefault(w("notKnown"))
    fun distance(meters: Double): String {
        val miles = country == "GB" || country == "US"; val n = Math.round(meters / (if (miles) 1609.344 else 1000.0) * 10) / 10.0
        return digits(if (n % 1.0 == 0.0) n.toInt().toString() else n.toString().let { if (arabic) it.replace('.', '٫') else it }) + " " + (if (miles) (if (arabic) "ميل" else "mi") else if (arabic) "كم" else "km")
    }

    fun list(xs: List<String>): String = when { xs.size < 2 -> xs.joinToString(""); arabic -> xs.joinToString(" و"); xs.size == 2 -> xs.joinToString(" and "); else -> xs.dropLast(1).joinToString(", ") + (if (country == "US") "," else "") + " and " + xs.last() }
    fun list(codes: List<String>, kind: String) = list(codes.map { w("$kind.$it") })
    /** English words that open a phrase drop their capital inside a sentence. */
    fun low(s: String) = if (arabic) s else s.replaceFirstChar { it.lowercase(locale) }

    fun item(l: LineFacts): String { val code = l.itemCode ?: return w("notKnown"); val name = w("item.$code"); return if (l.fillings.isNullOrEmpty() || !(Food.all.isBread(l) || code == "filled_pastry")) name else "$name (${low(list(l.fillings, "filling"))})" }
    /** "1 tray" and "2 trays". Arabic has its own plural from three to ten. */
    fun amount(n: Int?, unit: String?): String { if (n == null) return w("noCount"); val form = if (n == 1 && !arabic) "unitOne" else if (arabic && n in 3..10) "unitFew" else "unit"; return number(n) + (unit?.let { " " + w("$form.$it") } ?: "") }
    fun amount(l: LineFacts, n: Int? = l.quantity) = amount(n, l.unit)
    fun named(l: LineFacts, n: Int? = l.quantity) = item(l) + if (n == null) "" else separator + amount(l, n)
    fun fillings(l: LineFacts) = l.fillings?.let { if (it.isEmpty()) w("plain") else list(it, "filling") } ?: w("notKnown")
    fun allergens(l: LineFacts) = when { l.allergenCheckExhausted -> w("dontKnow"); l.allergens == null -> w("notKnown"); l.allergens.isEmpty() -> w("noneOfThese"); else -> list(l.allergens, "allergen") }
    fun printed(l: LineFacts): String = l.printedDate?.let { d -> d.date?.let { w("dates.${d.kind}") + " " + plainDate(it) } ?: w("unreadable") } ?: w("noLabel")
    fun yes(b: Boolean?) = b?.let { w(if (it) "yes" else "no") } ?: w("notKnown")

    /** The answer to one question, as the page with all of them shows it. */
    fun answer(form: Form, at: At, now: Instant): String { val l = form.line(at.line); return when (at.ask) {
        Ask.ITEM -> item(l.copy(fillings = null)); Ask.COUNT -> if (l.quantity == null) w("notKnown") else amount(l); Ask.KEPT -> l.keptAs?.let { w("keptAs.$it") } ?: w("notKnown")
        Ask.TEMP -> l.tempC?.let { t -> degrees(t) + (l.tempAt?.let { separator + at(it, now) } ?: "") } ?: w("notKnown"); Ask.OUT -> l.minutesOut?.let(::number) ?: w("notKnown")
        Ask.MADE -> dayTime(l.bakedAt, now); Ask.FILLING -> fillings(l); Ask.FRIDGE -> yes(l.needsChilling); Ask.DATE -> if (form.isAnswered(at) || l.printedDate != null) printed(l) else w("notKnown"); Ask.ALLERGENS -> allergens(l)
        Ask.WRAPPED -> yes(l.packaged); Ask.TORN -> yes(l.packagingDamaged); Ask.ALONE -> yes(l.leftUnattended); Ask.SERVED -> yes(l.servedBefore); Ask.HOME -> yes(l.homeMade); Ask.SPOILED -> yes(l.spoilage?.isNotEmpty())
    } }
    fun question(ask: Ask): String = w(when (ask) {
        Ask.ITEM -> "itemAsk"; Ask.COUNT -> "countAsk"; Ask.KEPT -> "keptAsk"; Ask.TEMP -> "tempAsk"; Ask.OUT -> "outAsk"; Ask.MADE -> "bakedAgo"; Ask.FILLING -> "fillingsAsk"; Ask.DATE -> "dateAsk"; Ask.ALLERGENS -> "allergensAsk"
        Ask.FRIDGE -> "ask.needsChilling"; Ask.WRAPPED -> "ask.packaged"; Ask.TORN -> "ask.packagingDamaged"; Ask.ALONE -> "ask.leftUnattended"; Ask.SERVED -> "ask.servedBefore"; Ask.HOME -> "ask.homeMade"; Ask.SPOILED -> "ask.spoilage"
    })
    fun label(ask: Ask): String = if (ask.isYesNo) question(ask) else w(if (ask == Ask.DATE) "label" else "field.${ask.fields[0]}")

    companion object {
        /** What the server reads: western digits, whatever keyboard they came from. */
        fun western(s: String): String = s.map { c -> c.digitToIntOrNull()?.let { '0' + it } ?: c }.joinToString("")
        fun wholeNumber(s: String): Int? = western(s.trim()).takeIf { it.isNotEmpty() && it.length <= 5 && it.all { c -> c in '0'..'9' } }?.toInt()
        /** A typed temperature, with either sign for minus and either decimal mark. Anything else is no reading at all. */
        fun temperature(s: String): Double? = western(s.trim()).replace('\u2212', '-').replace('\u2013', '-').replace(',', '.').replace('\u066b', '.').takeIf { Regex("-?\\d{1,3}(\\.\\d+)?").matches(it) }?.toDouble()
        fun iso(at: Instant): String = DateTimeFormatter.ofPattern("uuuu-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT).withZone(ZoneId.of("UTC")).format(at)
    }
}
