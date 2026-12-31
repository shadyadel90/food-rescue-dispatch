package app.stillwarm.core

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Reads what the API sends and writes what it takes. A null is always written, because null means "not known" and a missing field means nothing. */
val json = Json { ignoreUnknownKeys = true; encodeDefaults = true; explicitNulls = true }

@Serializable enum class Role { donor, dispatcher, charity, volunteer, admin }
@Serializable enum class Status {
    CAPTURED, NEEDS_INFO, READ_BACK, ON_HOLD, BLOCKED, IN_REVIEW, OFFERED, DECLINED, ACCEPTED, CLAIMED, PICKED_UP, RECEIVED, REJECTED, EXPIRED, CANCELLED;
    val isClosed get() = this in setOf(BLOCKED, DECLINED, RECEIVED, REJECTED, EXPIRED, CANCELLED)
    val isDraft get() = this in setOf(CAPTURED, NEEDS_INFO, READ_BACK)
}
@Serializable enum class Decision { ALLOW, HOLD, BLOCK }
/** What one rule said. PASS is not a decision about an offer. */
@Serializable enum class Outcome { PASS, ALLOW, HOLD, BLOCK }

@Serializable data class PrintedDate(val kind: String, val date: String? = null)
/** A dispatcher's own look at the food. The server adds who looked and when. */
@Serializable data class Look(val ok: Boolean)

/** One item. Null means "not known" and never "no". */
@Serializable data class LineFacts(
    val lineId: String,
    val itemCode: String? = null, val quantity: Int? = null, val unit: String? = null, val fillings: List<String>? = null, val needsChilling: Boolean? = null,
    /** When it was baked, cooked or made. */
    val bakedAt: String? = null,
    val printedDate: PrintedDate? = null, val allergens: List<String>? = null, val allergenCheckExhausted: Boolean = false,
    val packaged: Boolean? = null, val packagingDamaged: Boolean? = null, val leftUnattended: Boolean? = null, val servedBefore: Boolean? = null, val homeMade: Boolean? = null,
    val spoilage: List<String>? = null, val qualityInspection: Look? = null,
    /** A person measures the next four. The app never proposes a temperature. */
    val keptAs: String? = null, val tempC: Double? = null, val tempAt: String? = null, val minutesOut: Int? = null,
    val review: Look? = null,
)

@Serializable data class Offer(
    val id: String, val clientKey: String, val donorId: String, val receiverId: String? = null, val capturedAt: String, val status: Status,
    /** Who the food is from and for. Someone above the branches sees several. */
    val place: Place? = null,
    /** Proposed by the reader. Never given to the rules. */
    val draftLines: List<LineFacts> = emptyList(),
    /** Confirmed by a person. */
    val lines: List<LineFacts> = emptyList(),
    val confirmedBy: Signed? = null, val factsVersion: Int = 0, val warnings: List<Warning> = emptyList(), val ruleReport: Report? = null,
    val approval: Approval? = null, val charity: Taken? = null, val claim: Claim? = null, val handover: Handover? = null, val events: List<Event> = emptyList(),
    /** Text that reads like an order to the system. The server sends it to a dispatcher only. */
    val orders: List<String> = emptyList(),
    /** The server's own sentences for the rule results and the warnings, so no rule is explained in two ways. */
    val says: Says? = null,
    /** The second code, which the destination shows and the volunteer types. A run from before it has none. */
    val arrivalCode: SecondCode? = null, val arrival: Arrival? = null, val receipt: Receipt? = null, val receiptOverdue: Boolean = false, val closure: Closure? = null,
    /** Until when the destination may answer, while another one is left to ask. */
    val answerBy: String? = null,
    /** In practice nobody stands at the door, so the server says what the made-up partner says. */
    val told: String? = null,
) {
    @Serializable data class Signed(val userId: String)
    @Serializable data class Warning(val id: String, val code: String, val lineId: String? = null, val resolvedBy: String? = null)
    @Serializable data class Report(val decision: Decision, val lines: List<Line> = emptyList(), val results: List<Result> = emptyList()) {
        @Serializable data class Line(val lineId: String, val decision: Decision)
        @Serializable data class Result(val ruleId: String, val lineId: String? = null, val outcome: Outcome, val reason: String)
    }
    @Serializable data class Approval(val dispatcherId: String)
    @Serializable data class Taken(val quantities: Map<String, Int>)
    @Serializable data class Claim(val volunteerId: String)
    @Serializable data class Handover(val attempts: Int = 0, val locked: Boolean = false, val counts: Map<String, Int>? = null, val at: String? = null)
    @Serializable data class SecondCode(val attempts: Int = 0, val locked: Boolean = false)
    /** `how` is "code", "stated" or "signed". The results are only what stops an item. */
    @Serializable data class Arrival(val at: String, val how: String, val report: ArrivalReport = ArrivalReport())
    @Serializable data class ArrivalReport(val lines: List<Report.Line> = emptyList(), val results: List<Report.Result> = emptyList())
    @Serializable data class Receipt(val at: String, val result: String, val lines: Map<String, ReceivedLine>? = null)
    @Serializable data class ReceivedLine(val received: Int, val refused: Int, val reason: String? = null)
    @Serializable data class Closure(val reason: String)
    @Serializable data class Event(val seq: Int, val at: String, val type: String, val actor: Actor)
    @Serializable data class Actor(val kind: String, val role: Role? = null)
    @Serializable data class Says(val results: List<String> = emptyList(), val warnings: List<String> = emptyList())
    data class Travelling(val line: LineFacts, val most: Int)

    /** What a person confirmed, or the reader's draft until somebody has. */
    val shown get() = if (confirmedBy == null) draftLines else lines
    val openWarnings get() = warnings.filter { it.resolvedBy == null }
    fun says(w: Warning): String? = says?.warnings?.getOrNull(warnings.indexOf(w))

    /** What was counted at the first door, without the items that nobody took. */
    val carried: List<Travelling> get() = lines.mapNotNull { l -> handover?.counts?.get(l.lineId)?.takeIf { it > 0 }?.let { Travelling(l, it) } }

    /** The items that may travel, with the most that can be asked for now. */
    val travelling: List<Travelling> get() {
        val allowed = ruleReport?.lines.orEmpty().filter { it.decision == Decision.ALLOW }.map { it.lineId }.toSet()
        return lines.mapNotNull { l -> if (charity != null) charity.quantities[l.lineId]?.let { Travelling(l, it) } else if (l.lineId in allowed) Travelling(l, l.quantity ?: 0) else null }
    }
}

/** `several` is there only where food can go to more than one place. */
@Serializable data class Place(val timeZone: String, val donor: String, val receiver: String, val closes: String? = null, val pickupAt: String, val dropoffAt: String, val meters: Double, val several: Several? = null) {
    @Serializable data class Several(val type: String)
}
@Serializable data class Me(
    val id: String, val name: String, val role: Role, val country: String, val branch: String, val mustChange: Boolean = false, val now: String,
    val place: Place, val parties: Map<String, String> = emptyMap(), val reader: String = "offline",
    /** An admin has not said yet where this person belongs. */
    val noPlace: Boolean = false,
    /** This is a practice area. */
    val practice: Practice? = null,
) {
    @Serializable data class Practice(val partners: List<String> = emptyList())
}
/** What waits for the person. A note says what to do, and nothing about the food, a place or a person. */
@Serializable data class Inbox(val unread: Int = 0, val notes: List<Note> = emptyList())
@Serializable data class Note(val id: String, val kind: String, val offer: String? = null, val request: String? = null, val at: String, val read: Boolean = false)
@Serializable data class DayTotal(val day: String, val status: Status, val n: Int)
@Serializable data class Account(val id: String, val name: String, val login: String? = null, val role: Role, val branch: String, val closed: Boolean = false, val mustChange: Boolean = false, val you: Boolean = false)
@Serializable data class Branch(val path: String, val code: String? = null, val people: Int = 0)

@Serializable enum class Lang { @SerialName("en") en, @SerialName("ar") ar }
