package app.stillwarm.core

import java.io.File
import java.io.IOException
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertIs
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.yield
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

private val food = Food.all
private val noon = Instant.parse("2026-12-23T12:00:00Z")
private val place = Place("Europe/London", "Mare Lane Kitchen", "Canalside Pantry", "20:30", "2026-12-23T12:45:00.000Z", "2026-12-23T13:02:00.000Z", 1700.0)
private fun me(role: Role, id: String = role.name) = Me(id, "Sample", role, "GB", "gb", now = "2026-12-23T12:00:00.000Z", place = place)
private val loaves = LineFacts("l1", "loaf", 30, "piece", emptyList(), false, "2026-12-23T06:00:00.000Z", null, listOf("gluten_wheat"), false, true, false, false, false, false, emptyList())
private fun offer(status: Status, lines: List<LineFacts> = listOf(loaves), by: String = "donor") = Offer("o1", "k1", "donor", "receiver", "2026-12-23T11:00:00.000Z", status, lines = lines, draftLines = lines, confirmedBy = Offer.Signed(by), factsVersion = 1, ruleReport = Offer.Report(Decision.ALLOW, lines.map { Offer.Report.Line(it.lineId, Decision.ALLOW) }))

/** A server that answers from a list of offers and writes down what it was asked. */
private class Fake(var role: Role = Role.donor, var offers: List<Offer> = emptyList()) : Server {
    val asked = mutableListOf<Triple<String, String, String?>>(); var offline = false; var answers = mutableMapOf<String, Answer>()
    /** Something the person does while an answer is on its way. */ var meanwhile: (path: String) -> Unit = {}
    override suspend fun send(method: String, path: String, token: String?, body: String?): Answer {
        meanwhile(path); if (offline) throw IOException("no signal"); asked += Triple(method, path, body)
        answers.entries.find { path.startsWith(it.key) }?.let { return it.value }
        fun list(closed: Boolean) = json.encodeToString(Api.Page.serializer(), Api.Page(offers.filter { it.status.isClosed == closed }, null, "2026-12-23T12:00:00.000Z"))
        return when { path == "v1/sessions" -> Answer(201, """{"token":"t"}"""); path == "v1/me" -> Answer(200, json.encodeToString(Me.serializer(), me(role))); path.startsWith("v1/totals") -> Answer(200, """{"totals":[]}""")
            path.startsWith("v1/offers?") -> Answer(200, list("closed" in path)); path == "v1/offers" -> Answer(201, "{}")
            else -> offers.find { it.id in path }?.let { Answer(200, """{"offer":${json.encodeToString(Offer.serializer(), it)}}""") } ?: Answer(404, """{"error":"not_found"}""") }
    }
    fun commands() = asked.filter { "/commands" in it.second }.map { json.parseToJsonElement(it.third!!).jsonObject.getValue("type").jsonPrimitive.content }
}
private fun desk(f: Fake, shelf: Shelf? = MemoryShelf(), lang: Lang = Lang.en) = Desk(Services(f, { f }, shelf = { shelf }, now = { noon }), lang).also { runBlocking { it.signIn("London ", "a", "b") } }

class ApprovalTest {
    @Test fun `only a dispatcher who has not judged the food is offered the approval`() {
        for (role in Role.entries) assertEquals(role == Role.dispatcher, offer(Status.IN_REVIEW).step(me(role)) == Step.APPROVE, "$role")
        assertEquals(Step.COLLEAGUE, offer(Status.IN_REVIEW, by = "dispatcher").step(me(Role.dispatcher)))
        val settled = offer(Status.IN_REVIEW).copy(warnings = listOf(Offer.Warning("w1", "possible_mould", "l1", "dispatcher")))
        assertEquals(Step.COLLEAGUE, settled.step(me(Role.dispatcher))); assertEquals(Step.APPROVE, settled.step(me(Role.dispatcher, "dispatcher2")))
    }
    @Test fun `before the approval nobody is offered a step that moves the food`() {
        val moves = setOf(Step.ANSWER, Step.TAKE, Step.SHOW_CODE, Step.HANDOVER, Step.RECEIVE)
        for (s in listOf(Status.CAPTURED, Status.NEEDS_INFO, Status.READ_BACK, Status.ON_HOLD, Status.IN_REVIEW, Status.BLOCKED)) for (role in Role.entries) assertFalse(offer(s).step(me(role)) in moves, "$s $role")
    }
    @Test fun `food on hold or blocked has no approval, for any role`() { for (s in listOf(Status.ON_HOLD, Status.BLOCKED)) for (role in Role.entries) assertFalse(offer(s).step(me(role)) == Step.APPROVE) }
    @Test fun `an approval without a signal is refused and never kept for later`() = runBlocking {
        val f = Fake(Role.dispatcher, listOf(offer(Status.IN_REVIEW))); val shelf = MemoryShelf(); val d = desk(f, shelf); d.go(Page.One("o1"))
        f.offline = true; d.run(Command.Approve); assertEquals(Words(Lang.en)("needsNet"), d.state.value.error); assertTrue(shelf.all().isEmpty())
        f.offline = false; d.reconnected(); assertEquals(emptyList(), f.commands())
    }
    @Test fun `no command has a way round the rules, and each names the facts that were seen`() {
        val all = listOf(Command.ConfirmFacts(listOf(loaves)), Command.ResolveWarning("w", "corrected"), Command.Approve, Command.Accept, Command.AcceptPart(mapOf("l1" to 2)), Command.Decline, Command.Claim, Command.ReleaseClaim, Command.ReissueCode, Command.Handover("1234", mapOf("l1" to 2), false, true), Command.Receive(true), Command.Cancel)
        val may = setOf("type", "seen", "lines", "warningId", "finding", "answer", "quantities", "code", "counts", "spoilage", "packagingDamaged", "result")
        for (c in all) { val b = c.body(7); assertEquals("7", b.getValue("seen").jsonPrimitive.content); assertTrue(may.containsAll(b.keys), "${b.keys}") }
    }
    @Test fun `opening an offer or changing its facts sends nothing until somebody confirms`() = runBlocking {
        val f = Fake(Role.donor, listOf(offer(Status.READ_BACK).copy(confirmedBy = null, lines = emptyList()))); val d = desk(f); d.go(Page.One("o1"))
        d.form { it.change(At("l1", Ask.TORN)).yesNo(food, false) }; assertEquals(emptyList(), f.commands()); d.confirm(); assertEquals(listOf("confirmFacts"), f.commands())
    }
}

class FormTest {
    private fun asks(item: String, f: (LineFacts) -> LineFacts = { it }) = f(LineFacts("l1", item)).let { food.asks(it, it) }
    @Test fun `soup is asked its temperature and carrots are not`() {
        assertTrue(asks("cooked_meal").containsAll(listOf(Ask.KEPT, Ask.TEMP, Ask.OUT, Ask.MADE, Ask.DATE))); assertTrue(asks("vegetables").none { it in setOf(Ask.KEPT, Ask.TEMP, Ask.OUT, Ask.MADE, Ask.DATE) })
        assertFalse(Ask.TEMP in asks("loaf")); assertTrue(Ask.TEMP in asks("loaf") { it.copy(needsChilling = true) }); assertTrue(Ask.TEMP in asks("loaf") { it.copy(fillings = listOf("cream")) })
        assertFalse(Ask.DATE in asks("cooked_meal") { it.copy(keptAs = "hot") })
    }
    @Test fun `every item has its questions, and every one always asks about allergens and spoilage`() { assertEquals(27, food.items.size); for (i in food.items.keys) assertTrue(asks(i).containsAll(listOf(Ask.ALLERGENS, Ask.SPOILED, Ask.COUNT)), i) }
    @Test fun `a question that is skipped stays unknown`() {
        var f = Form(listOf(LineFacts("l1", "vegetables", 8, "bag")), emptyList()).start(food); val first = f.at!!; assertEquals(Ask.ALLERGENS, first.ask)
        while (f.at != null) f = f.skip(food); assertEquals(LineFacts("l1", "vegetables", 8, "bag"), f.stated().single()); assertEquals(8 - 1, f.open(food).size)
    }
    @Test fun `not sure takes back an answer that was there`() {
        val f = Form(listOf(loaves), emptyList()); for (a in listOf(Ask.FRIDGE, Ask.ALLERGENS, Ask.MADE, Ask.COUNT)) { val at = At("l1", a); assertTrue(f.isAnswered(at)); val after = f.change(at).skip(food); assertNull(after.at); assertFalse(after.isAnswered(at), "$a") }
        val unread = LineFacts("l1", "milk", printedDate = PrintedDate("unreadable")); assertEquals(unread, Form(listOf(unread), listOf(unread)).change(At("l1", Ask.DATE)).skip(food).stated().single())
    }
    @Test fun `no date is an answer, and it is not a date`() { var f = Form(listOf(LineFacts("l1", "milk")), emptyList()).change(At("l1", Ask.DATE)); f = f.noDate(food); assertNull(f.at); assertTrue(f.isAnswered(At("l1", Ask.DATE))); assertNull(f.stated().single().printedDate) }
    @Test fun `facts that are stated again lose the look somebody took`() { assertNull(Form(listOf(loaves.copy(review = Look(true), qualityInspection = Look(true))), emptyList()).stated().single().let { it.review ?: it.qualityInspection }) }
    @Test fun `unknown is sent as null, and a look is sent without a name`() {
        val line = json.encodeToJsonElement(LineFacts.serializer(), LineFacts("l1", review = Look(true))).jsonObject; assertEquals(JsonNull, line["allergens"]); assertEquals(JsonNull, line["tempC"]); assertEquals(setOf("ok"), line.getValue("review").jsonObject.keys)
    }
    @Test fun `a temperature is read as it was typed or not at all`() { assertEquals(-18.5, Formats.temperature("−١٨٫٥")); assertEquals(4.0, Formats.temperature("4")); for (x in listOf("", "warm", "4 C", "4.", "1000")) assertNull(Formats.temperature(x), x) }
    @Test fun `a dispatcher answers for each item before anything is sent`() {
        val two = listOf(loaves, loaves.copy(lineId = "l2")); val held = offer(Status.ON_HOLD, two).copy(ruleReport = Offer.Report(Decision.HOLD, results = two.map { Offer.Report.Result("R1", it.lineId, Outcome.HOLD, "review_no_rule") }))
        assertNull(held.reviewed(mapOf("l1" to true))); assertEquals(listOf(true, false), held.reviewed(mapOf("l1" to true, "l2" to false))!!.map { it.review!!.ok })
    }
}

class QueueTest {
    private fun queue(shelf: Shelf, status: () -> Int, sent: MutableList<String> = mutableListOf(), now: () -> Instant = { noon }) = Queue(shelf, Api({ _, _, _, b -> sent += b!!; status().let { if (it == 0) throw IOException() else Answer(it, "{}") } }, "t"), now)
    @Test fun `an offer stays on the phone until the server has taken it, with the same key`() = runBlocking {
        val shelf = MemoryShelf(); val sent = mutableListOf<String>(); var status = 0; var at = noon; val q = queue(shelf, { status }, sent) { at }; q.add(Waiting(message = "30 loaves", writtenAt = at.toEpochMilli()))
        q.send(); assertEquals(1, shelf.all().size); q.send(); assertEquals(1, sent.size, "it waits before the next try"); at = at.plusSeconds(6); status = 200; q.send(); assertTrue(shelf.all().isEmpty()); assertEquals(sent[0], sent[1])
    }
    @Test fun `a refused offer waits for a person, and does not hold up the next one`() = runBlocking {
        val shelf = MemoryShelf(); var n = 0; val q = queue(shelf, { if (n++ == 0) 400 else 201 }); q.add(Waiting(message = "a", writtenAt = 0)); q.add(Waiting(message = "b", writtenAt = 1)); q.send(); assertEquals(listOf("a" to true), shelf.all().map { it.message to it.refused })
    }
    @Test fun `the wait doubles up to ten minutes`() { assertEquals(listOf(5L, 10L, 20L), (1..3).map { Queue.wait(it) / 1000 }); assertEquals(600_000, Queue.wait(40)) }
    @Test fun `the file is sealed, and a file that cannot be opened is an error and not an empty queue`() {
        val f = File.createTempFile("queue", ".bin").also { it.delete() }; val flip = object : Sealer { override fun seal(plain: ByteArray) = byteArrayOf(9) + plain.map { (it.toInt() xor 0x55).toByte() }; override fun open(sealed: ByteArray): ByteArray { check(sealed[0] == 9.toByte()); return sealed.drop(1).map { (it.toInt() xor 0x55).toByte() }.toByteArray() } }
        SealedShelf(SealedFile(f, flip)).put(listOf(Waiting(message = "30 loaves", writtenAt = 0))); assertFalse("loaves" in f.readText()); assertEquals("30 loaves", SealedShelf(SealedFile(f, flip)).all().single().message)
        f.writeBytes(byteArrayOf(1, 2)); assertTrue(runCatching { SealedShelf(SealedFile(f, flip)) }.isFailure); f.delete()
    }
}

class DeskTest {
    @Test fun `an offer written without a signal is kept and sent once`() = runBlocking {
        val f = Fake(); val d = desk(f); f.offline = true; d.go(Page.Write); d.write("30 loaves"); d.submit(); assertEquals(listOf("30 loaves"), d.state.value.waiting.map { it.message }); assertEquals("", d.state.value.draft); assertTrue(d.state.value.offline)
        f.offline = false; d.reconnected(); assertTrue(d.state.value.waiting.isEmpty()); assertEquals(1, f.asked.count { it.first == "POST" && it.second == "v1/offers" })
    }
    @Test fun `without a safe place nothing is taken down`() = runBlocking { val f = Fake(); val d = desk(f, null); assertFalse(d.state.value.canStore); d.write("30 loaves"); d.submit(); assertEquals("30 loaves", d.state.value.draft); assertTrue(f.asked.none { it.first == "POST" && it.second == "v1/offers" }) }
    @Test fun `a session that ended empties the screen`() = runBlocking { val f = Fake(Role.dispatcher, listOf(offer(Status.IN_REVIEW))); val d = desk(f); assertEquals(1, d.state.value.open.size); f.answers["v1/offers?"] = Answer(401, "{}"); d.tick(); d.state.value.let { assertEquals(Phase.SIGNED_OUT, it.phase); assertTrue(it.open.isEmpty()); assertNull(it.me); assertNotNull(it.note) } }
    @Test fun `news never draws over a form that somebody is filling in`() = runBlocking {
        val f = Fake(Role.donor, listOf(offer(Status.READ_BACK).copy(confirmedBy = null))); val d = desk(f); d.go(Page.One("o1")); val form = d.state.value.form!!; f.offers = listOf(offer(Status.IN_REVIEW)); d.tick(); assertEquals(form, d.state.value.form); assertTrue(d.state.value.stale)
    }
    @Test fun `what a volunteer types while the news is on its way stays`() = runBlocking {
        val f = Fake(Role.volunteer, listOf(offer(Status.ACCEPTED))); val d = desk(f); d.go(Page.One("o1")); f.offers = listOf(offer(Status.CLAIMED).copy(claim = Offer.Claim("volunteer")))
        f.meanwhile = { if (it.startsWith("v1/offers/o1")) d.door { copy -> copy.copy(code = "12", torn = false) } }; d.tick(); assertEquals("12", d.state.value.door.code); assertEquals(false, d.state.value.door.torn); assertTrue(d.state.value.stale)
    }
    @Test fun `a wrong code keeps the counts and clears the code`() = runBlocking {
        val o = offer(Status.CLAIMED).copy(charity = Offer.Taken(mapOf("l1" to 30)), claim = Offer.Claim("volunteer"), handover = Offer.Handover()); val f = Fake(Role.volunteer, listOf(o)); val d = desk(f); d.go(Page.One("o1"))
        d.door { it.copy(code = "1234", counts = mapOf("l1" to 28)) }; d.handOver(); assertEquals(Words(Lang.en)("answerBoth"), d.state.value.error); assertEquals(emptyList(), f.commands())
        f.answers["v1/offers/o1/commands"] = Answer(409, """{"error":"wrong_code","offer":${json.encodeToString(Offer.serializer(), o.copy(handover = Offer.Handover(1)))}}""")
        d.door { it.copy(torn = false, spoiled = false) }; d.handOver(); d.state.value.let { assertEquals("", it.door.code); assertEquals(28, it.door.counts["l1"]); assertEquals(1, it.offer!!.handover!!.attempts); assertNull(it.error) }
    }
    @Test fun `a lost signal at the door clears nothing that was typed`() = runBlocking {
        val f = Fake(Role.volunteer, listOf(offer(Status.CLAIMED).copy(charity = Offer.Taken(mapOf("l1" to 30)), claim = Offer.Claim("volunteer"), handover = Offer.Handover()))); val d = desk(f); d.go(Page.One("o1"))
        val typed = Door("1234", mapOf("l1" to 28), torn = false, spoiled = false); d.door { typed }; f.offline = true; d.handOver(); assertEquals(typed, d.state.value.door); assertEquals(Words(Lang.en)("needsNet"), d.state.value.error)
    }
    @Test fun `a look that could not be sent can be answered again`() = runBlocking {
        val held = offer(Status.ON_HOLD).copy(ruleReport = Offer.Report(Decision.HOLD, results = listOf(Offer.Report.Result("R1", "l1", Outcome.HOLD, "review_no_rule")))); val f = Fake(Role.dispatcher, listOf(held)); val d = desk(f); d.go(Page.One("o1"))
        f.offline = true; d.look("l1", true); assertTrue(d.state.value.looks.isEmpty()); f.offline = false; d.look("l1", true); assertEquals(listOf("confirmFacts"), f.commands())
    }
    @Test fun `a slow answer about one offer never takes the place of the next`() = runBlocking {
        val f = Fake(Role.dispatcher, listOf(offer(Status.IN_REVIEW), offer(Status.IN_REVIEW).copy(id = "o2", clientKey = "k2"))); val gate = CompletableDeferred<Unit>()
        val slow = Server { m, p, t, b -> if (p.startsWith("v1/offers/o1")) gate.await(); f.send(m, p, t, b) }
        val d = Desk(Services(slow, { f }, shelf = { MemoryShelf() }, now = { noon }), Lang.en); d.signIn("london", "a", "b")
        val first = launch { d.go(Page.One("o1")) }; yield(); d.back(); d.go(Page.One("o2")); gate.complete(Unit); first.join(); assertEquals("o2", d.state.value.offer?.id)
        d.go(Page.One("o2")); assertEquals(1, d.state.value.pages.size)
    }
    @Test fun `older closed offers stay on the list after the next look for news`() = runBlocking {
        fun page(id: String, next: String?) = Answer(200, json.encodeToString(Api.Page.serializer(), Api.Page(listOf(offer(Status.RECEIVED).copy(id = id)), next, "2026-12-23T12:00:00.000Z")))
        val f = Fake(Role.dispatcher); f.answers["v1/offers?state=closed&before"] = page("old", null); f.answers["v1/offers?state=closed"] = page("new", "x"); val d = desk(f); assertEquals("x", d.state.value.older)
        d.loadOlder(); d.tick(); assertEquals(listOf("new", "old"), d.state.value.closed.map { it.id }); assertNull(d.state.value.older)
    }
    @Test fun `the charity takes part of it only when a number was made smaller`() = runBlocking {
        val f = Fake(Role.charity, listOf(offer(Status.OFFERED))); val d = desk(f); d.go(Page.One("o1")); d.take(); d.door { it.copy(counts = mapOf("l1" to 12)) }; d.take()
        assertEquals(listOf("accept_all", "accept_part"), f.asked.filter { "/commands" in it.second }.map { json.parseToJsonElement(it.third!!).jsonObject.getValue("answer").jsonPrimitive.content })
    }
    @Test fun `signing out ends the session on the server, and does not need a signal`() = runBlocking {
        val f = Fake(); val d = desk(f); f.meanwhile = { if (it == "v1/sessions") assertEquals(Phase.SIGNED_OUT, d.state.value.phase) }; d.signOut(); assertEquals("DELETE" to "v1/sessions", f.asked.last().let { it.first to it.second })
        val g = Fake(); val e = desk(g); g.offline = true; e.signOut(); assertEquals(Phase.SIGNED_OUT, e.state.value.phase)
    }
    @Test fun `back leaves a question, then the page, then the app`() = runBlocking {
        val f = Fake(Role.donor, listOf(offer(Status.IN_REVIEW))); val d = desk(f); d.go(Page.One("o1")); d.edit(); d.form { it.change(At("l1", Ask.COUNT)) }
        assertTrue(d.back()); assertNull(d.state.value.form!!.at); assertTrue(d.back()); assertNull(d.state.value.form); assertTrue(d.back()); assertTrue(d.state.value.pages.isEmpty()); assertFalse(d.back())
    }
}

/** What the real API answered, saved for the iPhone app. Both apps read the same file. */
class ContractTest {
    @Serializable private class Saved(val role: Role, val me: Me, val open: List<Offer>, val closed: List<Offer>, val one: Offer?, val mine: List<String>, val colleague: List<String>, val totals: List<DayTotal>?)
    @Test fun `every answer of the API is read, and the lists agree with the server`() {
        val all = json.decodeFromString(kotlinx.serialization.builtins.ListSerializer(Saved.serializer()), resource("london.json")); assertEquals(Role.entries.size, all.size)
        for (x in all) { assertEquals(x.mine, x.open.filter { it.isMine(x.role, x.me.id) }.map { it.id }); assertEquals(x.colleague, (x.open + x.closed).filter { it.needsColleague(x.me.id) }.map { it.id }); x.one?.let { o -> assertTrue(o.events.isNotEmpty()); assertEquals(o.ruleReport?.results?.size ?: 0, o.says!!.results.size) } }
    }
}

class WordsTest {
    @Test fun `both languages have every word`() { val (en, ar) = listOf("en", "ar").map { Words.all.getValue(it).keys }; assertEquals(en, ar); for (l in Lang.entries) for (a in Ask.entries) { val f = Formats(Words(l), "UTC", "GB"); assertFalse("." in f.question(a).dropLast(1), f.question(a)); assertFalse("field." in f.label(a), f.label(a)) } }
    @Test fun `food made days ago is never taken for yesterday`() { val f = Formats(Words(Lang.en), "Europe/London", "GB"); assertEquals(listOf<Long?>(0, 1, 3, null), listOf("23T06", "22T23", "20T10", "24T06").map { f.daysAgo("2026-12-$it:00:00.000Z", noon) }) }
    @Test fun `numbers, times and amounts follow the language and the city`() {
        val en = Formats(Words(Lang.en), "Europe/London", "GB"); val ar = Formats(Words(Lang.ar), "Africa/Cairo", "EG"); val at = "2026-12-23T14:05:00.000Z"
        assertEquals("14:05", en.at(at, noon)); assertTrue(ar.at(at, noon).startsWith("٤:٠٥")); assertEquals("Yesterday, 14:05", en.at("2026-12-22T14:05:00.000Z", noon)); assertEquals("1 tray", en.amount(1, "tray")); assertEquals("٥ صواني", ar.amount(5, "tray")); assertEquals("Cream, Egg and Milk", en.list(listOf("Cream", "Egg", "Milk")))
        assertEquals("1.1 mi", en.distance(1700.0)); assertEquals("20:30", en.closing("20:30")); assertIs<String>(ar.plainDate("2026-12-25")); assertEquals("25 December 2026", en.plainDate("2026-12-25"))
    }
}
