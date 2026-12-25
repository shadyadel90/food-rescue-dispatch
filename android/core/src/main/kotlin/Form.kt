package app.stillwarm.core

import kotlinx.serialization.Serializable

/** The questions of each kind of food. The file is written from `factsNeeded` in packages/domain, so the rules and the form cannot disagree. */
@Serializable data class Food(
    val units: List<String>, val fillings: List<String>, val keptAs: List<String>, val kinds: Map<String, String>, val riskyFillings: List<String>,
    val items: Map<String, List<String>>, val chilledBread: List<String>, val allergens: Map<String, List<String>>,
) {
    fun isBread(l: LineFacts) = l.itemCode == null || kinds[l.itemCode] == "dry_bakery"
    /** Bread with a risky filling, or bread that needs a fridge, is prepared food, whatever it is called. */
    fun kind(l: LineFacts): String? = l.itemCode?.let { if (isBread(l) && (l.needsChilling == true || l.fillings.orEmpty().any(riskyFillings::contains))) "prepared" else kinds[it] }
    private fun needed(l: LineFacts): List<String> = when { l.itemCode == null -> items.getValue("loaf"); isBread(l) && kind(l) == "prepared" -> chilledBread; else -> items.getValue(l.itemCode) }

    /** Which questions this item needs, in the order a person would answer them. `draft` is what the reader wrote. */
    fun asks(l: LineFacts, draft: LineFacts?): List<Ask> {
        val need = needed(l).toSet()
        return Ask.entries.filter { ask ->
            when (ask) {
                // Bread keeps its two own questions, so a wrong tap can be taken back.
                Ask.FILLING, Ask.FRIDGE -> isBread(l)
                Ask.ALLERGENS -> true
                Ask.DATE -> draft?.printedDate?.kind == "unreadable" || (kind(l) in DATED && l.keptAs != "hot" && draft?.printedDate == null)
                else -> ask.fields.any(need::contains)
            }
        }
    }
    companion object {
        private val DATED = setOf("prepared", "dairy_eggs", "meat_fish", "packaged", "drinks", "frozen")
        val all: Food by lazy { json.decodeFromString(serializer(), resource("food.json")) }
    }
}
internal fun resource(name: String): String = checkNotNull(Food::class.java.classLoader!!.getResourceAsStream(name)) { "$name is missing. Run npm run android:assets" }.use { it.readBytes().decodeToString() }

/** One question on one screen. */
enum class Ask(vararg val fields: String) {
    ITEM("itemCode"), COUNT("quantity", "unit"), KEPT("keptAs"), TEMP("tempC", "tempAt"), OUT("minutesOut"), MADE("bakedAt"), FILLING("fillings"), FRIDGE("needsChilling"), DATE("printedDate"), ALLERGENS("allergens"),
    WRAPPED("packaged"), TORN("packagingDamaged"), ALONE("leftUnattended"), SERVED("servedBefore"), HOME("homeMade"), SPOILED("spoilage");
    /** Questions with the answers Yes and No, and nothing chosen beforehand. */
    val isYesNo get() = this in setOf(FRIDGE, WRAPPED, TORN, ALONE, SERVED, HOME, SPOILED)
}

data class At(val line: String, val ask: Ask)

/** The facts while a person states them. Nothing in here is confirmed, and leaving a question open leaves it "not known". */
data class Form(
    val lines: List<LineFacts>, val drafts: List<LineFacts>,
    /** Items whose donor looked and found no date. The facts have no such answer: there, no date is simply no date. */
    val undated: Set<String> = emptySet(),
    val skipped: Set<At> = emptySet(),
    /** The question on the screen, or null for the page that shows all of them. */
    val at: At? = null,
    /** Opened from that page, so the answer goes back to it. */
    val single: Boolean = false,
) {
    fun line(id: String) = lines.first { it.lineId == id }
    fun all(food: Food): List<At> = lines.flatMap { l -> food.asks(l, drafts.find { it.lineId == l.lineId }).map { At(l.lineId, it) } }
    fun isAnswered(at: At): Boolean = line(at.line).let { l ->
        when (at.ask) {
            Ask.ITEM -> l.itemCode != null; Ask.COUNT -> l.quantity != null && l.unit != null; Ask.KEPT -> l.keptAs != null; Ask.TEMP -> l.tempC != null && l.tempAt != null; Ask.OUT -> l.minutesOut != null
            Ask.MADE -> l.bakedAt != null; Ask.FILLING -> l.fillings != null; Ask.FRIDGE -> l.needsChilling != null; Ask.DATE -> l.lineId in undated || l.printedDate?.date != null
            Ask.ALLERGENS -> l.allergens != null || l.allergenCheckExhausted
            Ask.WRAPPED -> l.packaged != null; Ask.TORN -> l.packagingDamaged != null; Ask.ALONE -> l.leftUnattended != null; Ask.SERVED -> l.servedBefore != null; Ask.HOME -> l.homeMade != null; Ask.SPOILED -> l.spoilage != null
        }
    }
    fun open(food: Food) = all(food).filter { !isAnswered(it) }
    /** From 0 to 1, for the line at the top of the screen. */
    fun progress(food: Food): Float = all(food).let { xs -> if (xs.isEmpty()) 1f else xs.count { isAnswered(it) || it in skipped }.toFloat() / xs.size }
    private fun after(food: Food): Form = if (single) copy(at = null, single = false) else copy(at = all(food).firstOrNull { !isAnswered(it) && it !in skipped })

    fun start(food: Food) = copy(single = false).after(food)
    fun change(at: At) = copy(at = at, single = true, skipped = skipped - at)
    fun edit(id: String, f: (LineFacts) -> LineFacts) = copy(lines = lines.map { if (it.lineId == id) f(it) else it })
    fun answer(food: Food, f: (LineFacts) -> LineFacts): Form { val now = at ?: return this; return edit(now.line, f).let { if (now.ask == Ask.DATE) it.copy(undated = undated - now.line) else it }.after(food) }
    fun noDate(food: Food): Form { val now = at ?: return this; return edit(now.line) { it.copy(printedDate = null) }.copy(undated = undated + now.line).after(food) }
    /** "Not sure" is an honest answer: the fact is unknown, also when there was an answer before, and the rules hold the offer. */
    fun skip(food: Food): Form { val now = at ?: return this; return edit(now.line) { it.without(now.ask) }.copy(skipped = skipped + now, undated = if (now.ask == Ask.DATE) undated - now.line else undated).after(food) }
    private fun LineFacts.without(ask: Ask): LineFacts = when (ask) {
        Ask.ITEM -> copy(itemCode = null); Ask.COUNT -> copy(quantity = null, unit = null); Ask.KEPT -> copy(keptAs = null); Ask.TEMP -> copy(tempC = null, tempAt = null); Ask.OUT -> copy(minutesOut = null)
        Ask.MADE -> copy(bakedAt = null); Ask.FILLING -> copy(fillings = null); Ask.FRIDGE -> copy(needsChilling = null); Ask.ALLERGENS -> copy(allergens = null, allergenCheckExhausted = false)
        Ask.DATE -> if (printedDate?.date == null) this else copy(printedDate = null) // a date nobody could read stays one
        Ask.WRAPPED -> copy(packaged = null); Ask.TORN -> copy(packagingDamaged = null); Ask.ALONE -> copy(leftUnattended = null); Ask.SERVED -> copy(servedBefore = null); Ask.HOME -> copy(homeMade = null); Ask.SPOILED -> copy(spoilage = null)
    }
    fun yesNo(food: Food, yes: Boolean): Form = when (at?.ask) {
        Ask.FRIDGE -> answer(food) { it.copy(needsChilling = yes) }; Ask.WRAPPED -> answer(food) { it.copy(packaged = yes) }; Ask.TORN -> answer(food) { it.copy(packagingDamaged = yes) }
        Ask.ALONE -> answer(food) { it.copy(leftUnattended = yes) }; Ask.SERVED -> answer(food) { it.copy(servedBefore = yes) }; Ask.HOME -> answer(food) { it.copy(homeMade = yes) }
        Ask.SPOILED -> answer(food) { it.copy(spoilage = if (yes) listOf("damage") else emptyList()) }; else -> this
    }
    /** A look at the food belongs to the facts it was made on, so facts that are stated again need a new one. */
    fun stated(): List<LineFacts> = lines.map { it.copy(qualityInspection = null, review = null) }

    companion object {
        fun of(o: Offer): Form = Form(o.shown.ifEmpty { listOf(LineFacts("l1")) }, o.draftLines, undated = if (o.confirmedBy != null) o.lines.filter { it.printedDate == null }.map { it.lineId }.toSet() else emptySet())
    }
}
