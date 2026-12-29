package app.stillwarm.core

import java.time.Duration
import java.time.Instant
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update

enum class Phase { STARTING, SIGNED_OUT, CHOOSE_PASSWORD, READY }
enum class Tab { OFFERS, CLOSED, MORE }
/** A page on top of the tabs. */
sealed interface Page {
    data object Write : Page
    data class One(val id: String) : Page
    data object Password : Page
    data object Totals : Page
    data object People : Page
    data class Person(val id: String) : Page
    data object AddPerson : Page
    data object Notes : Page
}
data class Door(val code: String = "", val counts: Map<String, Int> = emptyMap(), val torn: Boolean? = null, val spoiled: Boolean? = null)
/** What the destination types when it signs. `alone` means without the volunteer's phone, and then it states the time. `late` is what the server stopped for that time. */
data class Signing(val alone: Boolean = false, val refusing: Boolean = false, val counts: Map<String, Int> = emptyMap(), val why: Map<String, String> = emptyMap(), val arrivedAt: String? = null, val late: List<Offer.Report.Result> = emptyList())
data class Secret(val login: String, val password: String)

data class State(
    val lang: Lang, val phase: Phase = Phase.STARTING, val sample: Boolean = false, val me: Me? = null, val tab: Tab = Tab.OFFERS, val pages: List<Page> = emptyList(),
    val open: List<Offer> = emptyList(), val closed: List<Offer> = emptyList(), val older: String? = null, val totals: List<DayTotal> = emptyList(), val waiting: List<Waiting> = emptyList(),
    val loaded: Boolean = false, val failed: Boolean = false, val trace: String? = null, val offline: Boolean = false, val busy: Boolean = false, val canStore: Boolean = false, val seenAt: String? = null,
    val note: String? = null, val error: String? = null,
    val draft: String = "",
    /** The offer that is open, and what the person is typing about it. */
    val offer: Offer? = null, val form: Form? = null, val stale: Boolean = false, val dirty: Boolean = false, val code: String? = null, val door: Door = Door(), val sign: Signing = Signing(), val looks: Map<String, Boolean> = emptyMap(),
    val inbox: Inbox = Inbox(),
    val people: List<Account> = emptyList(), val branches: List<Branch> = emptyList(), /** Shown until the admin moves on, and kept nowhere. */ val secret: Secret? = null,
    /** The server's clock is the one that counts. */
    val skew: Duration = Duration.ZERO,
) {
    val words get() = Words(lang)
    val formats get() = Formats(words, me?.place?.timeZone ?: "UTC", me?.country ?: "GB")
    val mine get() = me?.let { m -> open.filter { it.isMine(m.role, m.id) } }.orEmpty()
    val others get() = me?.let { m -> open.filterNot { it.isMine(m.role, m.id) } }.orEmpty()
    fun donor(o: Offer) = me?.parties?.get(o.donorId) ?: o.place?.donor ?: me?.place?.donor ?: ""
    /** Empty while no place is chosen. The place of the person is never shown in its stead where there are several. */
    fun receiver(o: Offer) = o.receiverId?.let { me?.parties?.get(it) } ?: o.place?.receiver ?: me?.place?.takeIf { it.several == null }?.receiver ?: ""
    fun place(o: Offer) = o.place ?: me!!.place
}

/** What the arrival check stopped: from the code, or else from the time that somebody stated. */
fun Offer.late(s: Signing): List<Offer.Report.Result> = arrival?.report?.results ?: s.late

/** What differs between the phone, the sample and a test. */
class Services(
    val server: Server?, val sample: (String) -> Server, val saveToken: (String?) -> Unit = {}, val token: () -> String? = { null },
    /** One shelf for each person, so an offer written by one is never sent in the name of another. Null when the phone cannot keep it safely. */
    val shelf: (userId: String) -> Shelf?, val saveLang: (Lang) -> Unit = {}, val now: () -> Instant = Instant::now,
    /** Makes the phone's key before the first thing is sealed. That can take long on a slow phone, so it must not hold up the screen. */
    val prepare: suspend () -> Unit = {},
)

/** Everything the app knows and does, without a single view. Runs on one thread, so nothing here is locked. */
class Desk(private val s: Services, lang: Lang) {
    private val flow = MutableStateFlow(State(lang))
    val state: StateFlow<State> = flow.asStateFlow()
    private val st get() = flow.value
    private val w get() = st.words
    private val food = Food.all
    private var api: Api? = s.server?.let { Api(it, s.token()) }
    private var queue: Queue? = null
    /** Goes up with each sign-in and sign-out, so an answer to the last person never reaches the next one. */
    private var turn = 0
    private inline fun set(f: (State) -> State) = flow.update(f)
    val now: Instant get() = s.now().plus(st.skew)
    /** Without an address, only the sample can be opened. */
    val hasServer get() = s.server != null

    // Signing in

    suspend fun start() {
        val mine = turn; val api = api
        if (api?.token == null) { set { it.copy(phase = Phase.SIGNED_OUT) }; return }
        try {
            val me = api.me(); if (mine != turn) return
            set { it.copy(me = me, skew = skewTo(me.now)) }
            if (me.mustChange) { set { it.copy(phase = Phase.CHOOSE_PASSWORD) }; return }
            val shelf = if (st.sample) MemoryShelf() else runCatching { s.shelf(me.id) }.getOrNull()
            queue = shelf?.let { Queue(it, api, s.now) }
            set { it.copy(phase = Phase.READY, canStore = shelf != null, waiting = queue?.all().orEmpty()) }
            send(); refresh()
        } catch (e: ApiError) {
            if (mine != turn) return
            if (e.endsSession) leave(w("ended")) else if (e.code == "web") leave(w("onTheWeb")) else set { it.copy(failed = true, offline = e.isOffline, trace = e.trace, phase = Phase.READY) }
        }
    }
    private fun skewTo(iso: String) = runCatching { Duration.between(s.now(), Instant.parse(iso)) }.getOrDefault(Duration.ZERO)
    suspend fun signIn(branch: String, login: String, password: String) = busy {
        val api = api ?: return@busy
        try { api.token = api.signIn(branch.trim().lowercase(), login.trim(), password) } catch (e: ApiError) { val key = "signInErrors.${e.code}"; set { it.copy(error = w(if (w.has(key)) key else "signInErrors.other")) }; return@busy }
        s.prepare(); s.saveToken(api.token); start()
    }
    /** The sample: invented people on a server inside the app. The person chooses who to be. */
    suspend fun signInToSample(login: String) = busy {
        leave(null); val api = Api(s.sample(if (st.lang == Lang.ar) "EG" else "GB")); this.api = api; set { it.copy(sample = true) }
        try { api.token = api.signIn("sample", login, "sample"); start() } catch (_: ApiError) { leave(w("signInErrors.other")) }
    }
    fun signOut() = leave(null)
    private fun leave(note: String?) {
        turn++; if (!st.sample) s.saveToken(null)
        api = s.server?.let { Api(it) }; queue = null
        flow.value = State(st.lang, Phase.SIGNED_OUT, note = note, busy = st.busy)
    }
    /** Every session from before ends on the server, so the person signs in again with the new password. */
    suspend fun changePassword(old: String, fresh: String) = busy {
        try { api!!.changePassword(old, fresh); leave(w("chosen")) } catch (e: ApiError) {
            if (e.endsSession) leave(w("ended")) else { val key = "passwordErrors.${e.code}"; set { it.copy(error = w(if (w.has(key)) key else "passwordErrors.other")) } }
        }
    }
    suspend fun setLang(lang: Lang) { if (lang == st.lang) return; s.saveLang(lang); set { it.copy(lang = lang, note = null, error = null) }; st.offer?.let { if (st.form?.at == null && !st.dirty) load(it.id) } }

    private inline fun busy(work: () -> Unit) { if (st.busy) return; set { it.copy(busy = true, error = null, note = null) }; try { work() } finally { set { it.copy(busy = false) } } }

    // Moving about

    fun show(tab: Tab) = set { it.copy(tab = tab, pages = emptyList(), offer = null, form = null, error = null, note = null) }
    suspend fun go(page: Page) {
        if (st.pages.lastOrNull() == page) return // a second tap on the same row
        set { it.copy(pages = it.pages + page, error = null, note = null, secret = null) }
        when (page) { is Page.One -> { set { it.copy(offer = null, form = null) }; load(page.id); read(page.id) }; Page.People -> loadPeople(); else -> {} }
    }
    /** One step back: out of a question, then out of the page. Returns false when there is nothing to go back from. */
    fun back(): Boolean {
        val form = st.form
        if (form?.at != null && (form.single || form.lines.any { l -> l.itemCode != null })) {
            val before = if (form.single) null else form.all(food).takeWhile { it != form.at }.lastOrNull()
            if (form.single) { set { it.copy(form = form.copy(at = null, single = false), error = null) }; return true }
            if (before != null) { set { it.copy(form = form.copy(at = before, skipped = form.skipped - before), error = null) }; return true }
        }
        if (form != null && canKeep()) { stopEditing(); return true }
        if (st.pages.isEmpty()) { if (st.tab == Tab.OFFERS || st.phase != Phase.READY) return false; show(Tab.OFFERS); return true }
        set { it.copy(pages = it.pages.dropLast(1), offer = null, form = null, error = null, note = null, secret = null, stale = false, dirty = false) }
        return true
    }
    fun write(text: String) = set { it.copy(draft = text) }

    // Lists

    suspend fun refresh() {
        val me = st.me ?: return; val api = api ?: return; val mine = turn
        try {
            val (first, b, t) = coroutineScope {
                val a = async { api.offers() }; val b = async { api.offers(closed = true) }; val t = async { if (me.role == Role.dispatcher || me.role == Role.admin) api.totals() else emptyList() }
                // Without the notes the lists still show, for example while an older server answers.
                val n = async { try { api.inbox() } catch (_: ApiError) { null } }
                Triple(a.await() to n.await(), b.await(), t.await())
            }
            if (mine != turn) return
            val (a, notes) = first
            // Older offers that somebody asked for stay on the list, as long as the two parts still meet.
            val had = st.closed.takeIf { old -> b.offers.any { n -> old.any { it.id == n.id } } }
            set { it.copy(open = a.offers, closed = (b.offers + had.orEmpty()).distinctBy { o -> o.id }, older = if (had == null) b.next else it.older, totals = t, inbox = notes ?: it.inbox, loaded = true, failed = false, offline = false, trace = null, seenAt = a.now, skew = skewTo(a.now)) }
            news()
        } catch (e: ApiError) { if (mine == turn) listFailed(e) }
    }
    suspend fun loadOlder() {
        val from = st.older ?: return; val mine = turn
        try { val page = api!!.offers(closed = true, before = from); if (mine == turn) set { s -> s.copy(closed = (s.closed + page.offers).distinctBy { it.id }, older = page.next) } } catch (e: ApiError) { if (mine == turn) listFailed(e) }
    }
    private fun listFailed(e: ApiError) { if (e.endsSession) leave(w("ended")) else set { it.copy(offline = e.isOffline, trace = e.trace, failed = it.failed || !it.loaded) } }
    /** Called every ten seconds while the app is in front. */
    suspend fun tick() { if (st.phase != Phase.READY || st.busy) return; if (st.me == null) { start(); return }; send(); refresh() }

    // One offer

    /** `keep`: nobody asked for this offer again, so what the person typed while it was on its way is not drawn over. */
    suspend fun load(id: String, keep: Boolean = false) {
        val mine = turn
        try { val o = api!!.offer(id, st.lang); if (mine == turn) { if (keep && (st.form != null || st.dirty) && isOn(id)) set { it.copy(stale = true) } else put(o) } } catch (e: ApiError) { if (mine == turn && isOn(id)) say(e) }
    }
    private fun isOn(id: String) = (st.pages.lastOrNull() as? Page.One)?.id == id
    /** A slow answer about an offer that was left is dropped, so nobody acts on one offer while they think of another. */
    private suspend fun put(o: Offer) {
        val me = st.me ?: return; if (!isOn(o.id)) return
        set { it.copy(offer = o, stale = false, dirty = false, code = null, looks = emptyMap(), door = Door(counts = o.travelling.associate { t -> t.line.lineId to t.most }), sign = Signing(counts = o.carried.associate { t -> t.line.lineId to t.most }), form = if (me.role == Role.donor && o.status.isDraft) Form.of(o).start(food) else null) }
        readCode()
    }
    private suspend fun readCode() { val o = st.offer ?: return; val me = st.me ?: return; val step = o.step(me)
        if (step == Step.SHOW_CODE || (step == Step.SHOW_ARRIVAL && o.arrivalCode?.locked != true)) runCatching { if (step == Step.SHOW_CODE) api!!.code(o.id) else api!!.arrivalCode(o.id) }.onSuccess { c -> set { if (it.offer?.id == o.id) it.copy(code = c) else it } } }
    /** A form that someone is filling in is never drawn over. It says that the offer has moved on. */
    private suspend fun news() {
        val o = st.offer ?: return; val now = (st.open + st.closed).find { it.id == o.id } ?: return
        if (now.status != o.status || now.factsVersion != o.factsVersion || now.handover != o.handover || now.claim != o.claim || now.arrivalCode != o.arrivalCode || now.arrival != o.arrival || now.receiptOverdue != o.receiptOverdue) { if (st.form != null || st.dirty) set { it.copy(stale = true) } else load(o.id, keep = true) } else readCode()
    }
    suspend fun run(c: Command) = busy {
        val o = st.offer ?: return@busy; val mine = turn; val kept = st.form; val door = st.door; val sign = st.sign
        try { val fresh = api!!.run(c, o.id, o.factsVersion, st.lang); if (mine != turn) return@busy; put(fresh); refresh() } catch (e: ApiError) {
            if (mine != turn) return@busy
            // A refusal can still change the offer, such as a counted wrong code, so the server's copy is shown then too.
            e.offer?.let { put(it) }
            if (!isOn(o.id)) { if (e.endsSession) say(e); return@busy }
            // After a refusal, what the person typed is still there. Only a wrong code is cleared.
            if (c is Command.ConfirmFacts && e.code != "facts_changed" && kept != null) set { it.copy(form = kept, dirty = true) }
            if (st.offer?.status == Status.CLAIMED) set { it.copy(door = if (e.code == "wrong_code" || e.code == "handover_locked") door.copy(code = "") else door, dirty = it.dirty || (c is Command.Handover && it.offer?.handover?.locked != true)) }
            if (st.offer?.status == Status.PICKED_UP) set { it.copy(door = if (c is Command.Arrive && !e.isOffline) door.copy(code = "") else door, sign = sign.copy(refusing = false, late = if (c is Command.Receive && e.stopped.isNotEmpty()) e.stopped else sign.late), dirty = it.dirty || c is Command.Receive) }
            say(e)
        }
    }
    private fun say(e: ApiError) {
        if (e.endsSession) { leave(w("ended")); return }
        val role = st.me?.role
        val text = when {
            e.isOffline -> w("needsNet")
            e.code == "wrong_code" || e.code == "handover_locked" -> null // shown beside the code
            e.code == "rules_not_allow" && role == Role.dispatcher -> w("errors.stale")
            e.code == "rules_not_allow" && role == Role.volunteer -> w("errors.door")
            e.code == "not_found" -> w("notHere")
            else -> w(if (w.has("errors.${e.code}")) "errors.${e.code}" else "errors.other")
        }
        set { it.copy(error = text, offline = it.offline || e.isOffline) }
    }

    // Stating the facts

    fun form(f: (Form) -> Form) = set { it.copy(form = it.form?.let(f), dirty = true, error = null) }
    fun edit() = set { it.copy(form = it.offer?.let { o -> Form.of(o).let { f -> if (o.shown.isEmpty()) f.start(food) else f } }, error = null, note = null) }
    /** Somebody who opened the form by choice can leave it as it was. */
    fun canKeep(): Boolean { val o = st.offer ?: return false; return st.form != null && (o.confirmedBy != null || st.me?.role == Role.dispatcher) }
    fun stopEditing() = set { it.copy(form = null, dirty = false, error = null) }
    suspend fun confirm() { val f = st.form ?: return; run(Command.ConfirmFacts(f.stated())) }
    /** One answer for each item. The last one sends them all. */
    suspend fun look(line: String, ok: Boolean) { set { it.copy(looks = it.looks + (line to ok), dirty = true) }; val o = st.offer ?: return; val all = o.reviewed(st.looks) ?: return
        run(Command.ConfirmFacts(all))
        // Not sent, for example without a signal. The last question comes back, so it can be answered again.
        if (st.offer === o) set { it.copy(looks = it.looks - line) }
    }

    // At the door

    fun door(f: (Door) -> Door) = set { it.copy(door = f(it.door), dirty = true, error = null) }
    suspend fun handOver() { val d = st.door; if (d.torn == null || d.spoiled == null) { set { it.copy(error = w("answerBoth")) }; return }; run(Command.Handover(Formats.western(d.code), d.counts, d.spoiled, d.torn)) }
    suspend fun arrive() = run(Command.Arrive(Formats.western(st.door.code)))
    fun sign(f: (Signing) -> Signing) = set { it.copy(sign = f(it.sign), dirty = true, error = null) }
    /** The destination signs without the volunteer's phone, or goes back to the code. */
    fun alone(on: Boolean) = set { it.copy(sign = it.sign.copy(alone = on, refusing = false, late = emptyList()), dirty = on, error = null) }
    /** One count for each item that was picked up. What came too late is always nothing, and the server checks that again. */
    suspend fun receive(good: Boolean, reason: String? = null) {
        val o = st.offer ?: return; val s = st.sign; val late = o.late(s).mapNotNull { it.lineId }.toSet(); val lines = LinkedHashMap<String, Got>()
        for (x in o.carried) {
            val id = x.line.lineId
            if (id in late) { lines[id] = Got(0); continue }
            val n = if (good) s.counts[id] ?: x.most else 0
            val why = if (good) s.why[id] else reason ?: "other"
            if (n < x.most && why == null) { set { it.copy(error = w("arrival.whyFirst")) }; return }
            lines[id] = Got(n, if (n < x.most) why else null)
        }
        if (o.arrival == null && s.arrivedAt == null) { set { it.copy(sign = it.sign.copy(refusing = false), error = w("arrival.whenFirst")) }; return }
        run(Command.Receive(good, lines, if (o.arrival == null) s.arrivedAt else null))
    }
    suspend fun take() { val o = st.offer ?: return; run(if (o.travelling.all { st.door.counts[it.line.lineId] == it.most }) Command.Accept else Command.AcceptPart(st.door.counts)) }

    // What waits for the person

    /** Opening what a note is about reads it. Without an id, every note is read. A lost answer only leaves them unread. */
    suspend fun read(about: String? = null) {
        val ids = st.inbox.notes.filter { !it.read && (about == null || it.offer == about) }.map { it.id }; if (ids.isEmpty()) return; val mine = turn
        try { val now = api!!.readNotes(ids); if (mine == turn) set { it.copy(inbox = now) } } catch (_: ApiError) {}
    }

    // Writing an offer

    /** Saved on the phone first and then sent, so a lost signal never loses an offer. */
    suspend fun submit() = busy {
        val q = queue ?: return@busy; val message = st.draft.trim(); if (message.isEmpty()) return@busy; val mine = turn
        val item = Waiting(message = message, writtenAt = s.now().toEpochMilli())
        try { q.add(item) } catch (_: Exception) { set { it.copy(error = w("saveFailed")) }; return@busy }
        set { it.copy(draft = "") }
        send(); if (mine != turn) return@busy
        val left = q.all().find { it.key == item.key }
        if (left != null) { set { it.copy(pages = it.pages.dropLast(1), offline = !left.refused) }; return@busy }
        refresh(); if (mine != turn) return@busy
        val made = st.open.find { it.clientKey.equals(item.key, ignoreCase = true) }
        when { made != null -> { set { it.copy(pages = it.pages.dropLast(1) + Page.One(made.id)) }; load(made.id) }
            !st.offline && st.trace == null -> set { it.copy(error = w("notOffer"), draft = message) } // a list that failed to load proves nothing
            else -> set { it.copy(pages = it.pages.dropLast(1)) } }
    }
    private suspend fun send() { val q = queue ?: return; val mine = turn; val signedIn = runCatching { q.send() }.getOrDefault(true); if (mine != turn) return; if (!signedIn) leave(w("ended")) else set { it.copy(waiting = q.all()) } }
    suspend fun reconnected() { runCatching { queue?.hurry() }; tick() }
    suspend fun remove(item: Waiting, correct: Boolean) { val q = queue ?: return; q.remove(item.key); set { it.copy(waiting = q.all(), draft = if (correct) item.message else it.draft) }; if (correct) go(Page.Write) }

    // Admin

    suspend fun loadPeople() { val mine = turn; try { val p = api!!.people(); val b = api!!.branches(); if (mine == turn) set { it.copy(people = p, branches = b) } } catch (e: ApiError) { if (mine == turn) adminSay(e) } }
    suspend fun addPerson(name: String, login: String, role: Role, branch: String) = manage { val l = login.trim().lowercase(); Secret(l, it.addPerson(name.trim(), l, role, branch)) }
    suspend fun newPassword(p: Account) = manage { Secret(p.login ?: "", it.newPassword(p.id)) }
    suspend fun setClosed(p: Account, closed: Boolean) = manage { it.setClosed(p.id, closed); null }
    private suspend fun manage(work: suspend (Api) -> Secret?) = busy { val mine = turn; try { val secret = work(api!!); if (mine != turn) return@busy; set { it.copy(secret = secret) }; loadPeople() } catch (e: ApiError) { if (mine == turn) adminSay(e) } }
    private fun adminSay(e: ApiError) { if (e.endsSession) leave(w("ended")) else set { it.copy(error = w(if (w.has("admin.errors.${e.code}")) "admin.errors.${e.code}" else "admin.errors.other")) } }
}
