package app.stillwarm.core

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonObjectBuilder
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.encodeToJsonElement
import kotlinx.serialization.json.put

/** Every step a person may take. None of them skips a rule, because the server has no such command. */
sealed interface Command {
    data class ConfirmFacts(val lines: List<LineFacts>) : Command
    data class ResolveWarning(val id: String, val finding: String) : Command
    data object Approve : Command
    data object Accept : Command
    data class AcceptPart(val quantities: Map<String, Int>) : Command
    data object Decline : Command
    data object Claim : Command
    data object ReleaseClaim : Command
    data object ReissueCode : Command
    data class Handover(val code: String, val counts: Map<String, Int>, val spoiled: Boolean, val torn: Boolean) : Command
    data class Receive(val good: Boolean) : Command
    data object Cancel : Command

    /** `seen` is the version of the facts on the screen. The server refuses a judgement about older facts. */
    fun body(seen: Int): JsonObject = buildJsonObject {
        fun type(t: String) = put("type", t)
        fun JsonObjectBuilder.counts(name: String, m: Map<String, Int>) = put(name, JsonObject(m.mapValues { JsonPrimitive(it.value) }))
        when (val c = this@Command) {
            is ConfirmFacts -> { type("confirmFacts"); put("lines", json.encodeToJsonElement(c.lines)) }
            is ResolveWarning -> { type("resolveWarning"); put("warningId", c.id); put("finding", c.finding) }
            Approve -> type("approve")
            Accept -> { type("charityRespond"); put("answer", "accept_all") }
            is AcceptPart -> { type("charityRespond"); put("answer", "accept_part"); counts("quantities", c.quantities) }
            Decline -> { type("charityRespond"); put("answer", "decline") }
            Claim -> type("claim")
            ReleaseClaim -> type("releaseClaim")
            ReissueCode -> type("reissueCode")
            is Handover -> { type("handover"); put("code", c.code); counts("counts", c.counts); put("spoilage", JsonArray(if (c.spoiled) listOf(JsonPrimitive("damage")) else emptyList())); put("packagingDamaged", c.torn) }
            is Receive -> { type("receive"); put("result", if (c.good) "received" else "rejected") }
            Cancel -> type("cancel")
        }
        put("seen", seen)
    }
}

/** What the person who is signed in can do with an offer now. It decides only what to draw. The server decides what is allowed. */
enum class Step { WAIT, CLOSED, RESULT, STATE_FACTS, OFFER_TO_STATE, SETTLE, APPROVE, COLLEAGUE, ANSWER, TAKE, SHOW_CODE, RUN_DESK, HANDOVER, RECEIVE }

fun Offer.step(me: Me): Step {
    val locked = handover?.locked == true
    return when (status) {
        Status.BLOCKED -> Step.RESULT
        Status.CAPTURED, Status.NEEDS_INFO, Status.READ_BACK -> when (me.role) { Role.donor -> Step.STATE_FACTS; Role.dispatcher -> Step.OFFER_TO_STATE; else -> Step.WAIT }
        Status.ON_HOLD -> if (me.role == Role.dispatcher) Step.SETTLE else Step.RESULT
        Status.IN_REVIEW -> when { me.role != Role.dispatcher -> Step.RESULT; needsColleague(me.id) -> Step.COLLEAGUE; else -> Step.APPROVE }
        Status.OFFERED -> if (me.role == Role.charity) Step.ANSWER else Step.WAIT
        Status.ACCEPTED -> if (me.role == Role.volunteer) Step.TAKE else Step.WAIT
        Status.CLAIMED -> when (me.role) { Role.donor -> if (locked) Step.WAIT else Step.SHOW_CODE; Role.dispatcher -> Step.RUN_DESK; Role.volunteer -> if (locked) Step.WAIT else Step.HANDOVER; else -> Step.WAIT }
        Status.PICKED_UP -> if (me.role == Role.charity) Step.RECEIVE else Step.WAIT
        else -> Step.CLOSED
    }
}
/** The word that says what an offer waits for. */
fun Offer.waitsFor(): String = when (status) {
    Status.OFFERED -> "waits.charity"; Status.ACCEPTED -> "waits.volunteer"; Status.PICKED_UP -> "travelling"
    Status.CLAIMED -> if (handover?.locked == true) "locked" else "settled"
    Status.IN_REVIEW, Status.ON_HOLD -> "waits.dispatcher"
    else -> "waits.donor"
}
/** Stating a fact, looking at the food and settling a doubt are judgements about safety, so a second person approves after any of them. */
fun Offer.needsColleague(userId: String): Boolean = confirmedBy?.userId == userId || warnings.any { it.resolvedBy == userId }

fun Offer.isMine(role: Role, userId: String): Boolean = when (role) {
    Role.donor -> status.isDraft || status == Status.ON_HOLD || status == Status.CLAIMED
    Role.dispatcher -> status == Status.IN_REVIEW || status == Status.ON_HOLD || (status == Status.CLAIMED && handover?.locked == true)
    Role.charity -> status == Status.OFFERED || status == Status.PICKED_UP
    Role.volunteer -> claim?.volunteerId == userId && (status == Status.CLAIMED || status == Status.PICKED_UP)
    Role.admin -> false
}
/** The donor may withdraw until a volunteer is on the way. So may a dispatcher. */
fun Offer.canWithdraw(role: Role): Boolean = (role == Role.donor || role == Role.dispatcher) && !status.isClosed && status != Status.CLAIMED && status != Status.PICKED_UP

/** Food that a dispatcher has to look at, and what for. */
data class ToReview(val line: LineFacts, val date: Boolean, val food: Boolean)
fun Offer.toReview(): List<ToReview> {
    fun held(l: LineFacts, test: (String) -> Boolean) = ruleReport?.results.orEmpty().any { it.lineId == l.lineId && it.outcome == Outcome.HOLD && test(it.reason) }
    val all = lines.map { ToReview(it, held(it) { r -> r == "date_quality_check" }, held(it) { r -> r.startsWith("review_") }) }
    // An earlier look is asked again, because the server signs both with the name of whoever answers now.
    return if (all.none { it.date || it.food }) emptyList() else all.map { it.copy(date = it.date || it.line.qualityInspection != null, food = it.food || it.line.review != null) }.filter { it.date || it.food }
}
/** The facts with the dispatcher's answers on them, or null while an item has no answer. */
fun Offer.reviewed(answers: Map<String, Boolean>): List<LineFacts>? {
    val asked = toReview()
    if (asked.isEmpty() || asked.any { answers[it.line.lineId] == null }) return null
    return lines.map { l -> val x = asked.find { it.line.lineId == l.lineId }; val look = answers[l.lineId]?.let(::Look); l.copy(qualityInspection = if (x?.date == true) look else null, review = if (x?.food == true) look else null) }
}
