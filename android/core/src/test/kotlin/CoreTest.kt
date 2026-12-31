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
        val moves = setOf(Step.ANSWER, Step.TAKE, Step.SHOW_CODE, Step.HANDOVER, Step.ARRIVE, Step.SHOW_ARRIVAL, Step.ARRIVAL_DESK, Step.END_RUN, Step.RECEIVE)
        for (s in listOf(Status.CAPTURED, Status.NEEDS_INFO, Status.READ_BACK, Status.ON_HOLD, Status.IN_REVIEW, Status.BLOCKED)) for (role in Role.entries) assertFalse(offer(s).step(me(role)) in moves, "$s $role")
    }
    @Test fun `food on hold or blocked has no approval, for any role`() { for (s in listOf(Status.ON_HOLD, Status.BLOCKED)) for (role in Role.entries) assertFalse(offer(s).step(me(role)) == Step.APPROVE) }
    @Test fun `an approval without a signal is refused and never kept for later`() = runBlocking {
        val f = Fake(Role.dispatcher, listOf(offer(Status.IN_REVIEW))); val shelf = MemoryShelf(); val d = desk(f, shelf); d.go(Page.One("o1"))
        f.offline = true; d.run(Command.Approve); assertEquals(Words(Lang.en)("needsNet"), d.state.value.error); assertTrue(shelf.all().isEmpty())
        f.offline = false; d.reconnected(); assertEquals(emptyList(), f.commands())
    }
    @Test fun `no command has a way round the rules, and each names the facts that were seen`() {
        val all = listOf(Command.ConfirmFacts(listOf(loaves)), Command.ResolveWarning("w", "corrected"), Command.Approve, Command.Accept, Command.AcceptPart(mapOf("l1" to 2)), Command.Decline, Command.Claim, Command.ReleaseClaim, Command.ReissueCode, Command.Handover("1234", mapOf("l1" to 2), false, true), Command.Receive(true), Command.Receive(true, mapOf("l1" to Got(1, "damaged")), "2026-12-23T11:50:00.000Z"), Command.Arrive("1234"), Command.ReissueArrivalCode, Command.CloseUnconfirmed("no_answer"), Command.Cancel)
        val may = setOf("type", "seen", "lines", "warningId", "finding", "answer", "quantities", "code", "counts", "spoilage", "packagingDamaged", "result", "arrivedAt", "reason")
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
    @Test fun `back leaves a question, then the page, then the app`() = runBlocking {
        val f = Fake(Role.donor, listOf(offer(Status.IN_REVIEW))); val d = desk(f); d.go(Page.One("o1")); d.edit(); d.form { it.change(At("l1", Ask.COUNT)) }
        assertTrue(d.back()); assertNull(d.state.value.form!!.at); assertTrue(d.back()); assertNull(d.state.value.form); assertTrue(d.back()); assertTrue(d.state.value.pages.isEmpty()); assertFalse(d.back())
    }
}

class ArrivalTest {
    private val travelling = offer(Status.PICKED_UP).copy(charity = Offer.Taken(mapOf("l1" to 30)), claim = Offer.Claim("volunteer"), handover = Offer.Handover(counts = mapOf("l1" to 30, "l2" to 0), at = "2026-12-23T11:30:00.000Z"), arrivalCode = Offer.SecondCode())
    private val arrived = travelling.copy(arrival = Offer.Arrival("2026-12-23T11:50:00.000Z", "code"))
    private fun bodies(f: Fake) = f.asked.filter { "/commands" in it.second }.map { json.parseToJsonElement(it.third!!).jsonObject }

    @Test fun `each role has its own step at the second door`() {
        fun steps(o: Offer) = listOf(Role.donor, Role.dispatcher, Role.charity, Role.volunteer, Role.admin).map { o.step(me(it)) }
        assertEquals(listOf(Step.WAIT, Step.ARRIVAL_DESK, Step.SHOW_ARRIVAL, Step.ARRIVE, Step.WAIT), steps(travelling))
        assertEquals(listOf(Step.WAIT, Step.ARRIVAL_DESK, Step.SHOW_ARRIVAL, Step.WAIT, Step.WAIT), steps(travelling.copy(arrivalCode = Offer.SecondCode(5, true))))
        assertEquals(listOf(Step.WAIT, Step.WAIT, Step.RECEIVE, Step.WAIT, Step.WAIT), steps(arrived))
        assertEquals(Step.RECEIVE, travelling.copy(arrivalCode = null).step(me(Role.charity))) // picked up before there was a second code
        assertEquals(Step.END_RUN, travelling.copy(receiptOverdue = true).step(me(Role.dispatcher)))
        assertEquals("travelling", travelling.waitsFor()); assertEquals("arrived", arrived.waitsFor())
    }
    @Test fun `a dispatcher is needed when the arrival code is locked or nobody signs`() {
        assertFalse(travelling.isMine(Role.dispatcher, "x")); assertTrue(travelling.copy(receiptOverdue = true).isMine(Role.dispatcher, "x")); assertTrue(travelling.copy(arrivalCode = Offer.SecondCode(5, true)).isMine(Role.dispatcher, "x"))
    }
    @Test fun `an item that nobody picked up is not signed for`() { assertEquals(listOf("l1" to 30), travelling.copy(lines = listOf(loaves, loaves.copy(lineId = "l2"))).carried.map { it.line.lineId to it.most }) }
    @Test fun `the old way of signing sends no lines and no time`() { assertEquals(setOf("type", "result", "seen"), Command.Receive(true).body(1).keys) }
    @Test fun `a wrong arrival code is cleared and counted`() = runBlocking {
        val f = Fake(Role.volunteer, listOf(travelling)); val d = desk(f); d.go(Page.One("o1")); d.door { it.copy(code = "١٢٣٤") }
        f.answers["v1/offers/o1/commands"] = Answer(409, """{"error":"wrong_code","detail":{"attemptsLeft":4},"offer":${json.encodeToString(Offer.serializer(), travelling.copy(arrivalCode = Offer.SecondCode(1)))}}""")
        d.arrive(); assertEquals("1234", bodies(f).single().getValue("code").jsonPrimitive.content)
        d.state.value.let { assertEquals("", it.door.code); assertEquals(1, it.offer!!.arrivalCode!!.attempts); assertNull(it.error) }
    }
    @Test fun `the destination sees its code, and the news of the arrival opens the receipt`() = runBlocking {
        val f = Fake(Role.charity, listOf(travelling)); f.answers["v1/offers/o1/arrival-code"] = Answer(200, """{"code":"4821"}"""); val d = desk(f); d.go(Page.One("o1")); assertEquals("4821", d.state.value.code)
        f.offers = listOf(arrived); d.tick(); assertEquals(Step.RECEIVE, d.state.value.offer!!.step(d.state.value.me!!)); assertEquals(30, d.state.value.sign.counts["l1"])
    }
    @Test fun `taking less needs a reason, and the code is the time`() = runBlocking {
        val f = Fake(Role.charity, listOf(arrived)); val d = desk(f); d.go(Page.One("o1")); d.sign { it.copy(counts = mapOf("l1" to 28)) }
        d.receive(true); assertEquals(Words(Lang.en)("arrival.whyFirst"), d.state.value.error); assertTrue(bodies(f).isEmpty())
        d.sign { it.copy(why = mapOf("l1" to "damaged")) }; d.receive(true); val b = bodies(f).single(); assertFalse("arrivedAt" in b)
        val line = b.getValue("lines").jsonObject.getValue("l1").jsonObject; assertEquals("28", line.getValue("received").jsonPrimitive.content); assertEquals("damaged", line.getValue("reason").jsonPrimitive.content)
    }
    @Test fun `alone, the destination states the time, and late food cannot be signed for`() = runBlocking {
        val f = Fake(Role.charity, listOf(travelling)); val d = desk(f); d.go(Page.One("o1")); d.alone(true); d.receive(true)
        assertEquals(Words(Lang.en)("arrival.whenFirst"), d.state.value.error); assertTrue(bodies(f).isEmpty())
        d.sign { it.copy(arrivedAt = "2026-12-23T11:55:00.000Z") }
        f.answers["v1/offers/o1/commands"] = Answer(409, """{"error":"rules_not_allow","detail":{"lines":["l1"],"results":[{"ruleId":"R2","lineId":"l1","outcome":"BLOCK","reason":"out_too_long","params":{"minutes":130,"limit":120}}]},"offer":${json.encodeToString(Offer.serializer(), travelling)}}""")
        d.receive(true); d.state.value.sign.let { assertEquals(listOf<String?>("l1"), it.late.map { r -> r.lineId }); assertTrue(it.alone); assertEquals("2026-12-23T11:55:00.000Z", it.arrivedAt) }
        d.receive(false); val last = bodies(f).last(); assertEquals("rejected", last.getValue("result").jsonPrimitive.content); assertEquals(setOf("received"), last.getValue("lines").jsonObject.getValue("l1").jsonObject.keys); assertTrue("arrivedAt" in last)
    }
    @Test fun `the stated time starts empty and stays between the pickup and now`() {
        val now = travelling.stepArrival(null, -1, noon); assertEquals("2026-12-23T12:00:00.000Z", now); assertEquals("2026-12-23T11:55:00.000Z", travelling.stepArrival(now, -1, noon)); assertEquals(now, travelling.stepArrival(now, 1, noon))
        assertEquals("2026-12-23T11:30:00.000Z", travelling.stepArrival("2026-12-23T11:31:00.000Z", -1, noon))
    }
}

class InboxTest {
    private fun inbox(read: Boolean) = """{"unread":${if (read) 0 else 1},"notes":[{"id":"7","kind":"answer","offer":"o1","request":null,"at":"2026-12-23T11:00:00.000Z","read":$read}]}"""
    @Test fun `opening an offer reads its note`() = runBlocking {
        val f = Fake(Role.charity, listOf(offer(Status.OFFERED))); f.answers["v1/inbox/read"] = Answer(200, inbox(true)); f.answers["v1/inbox"] = Answer(200, inbox(false)); val d = desk(f); assertEquals(1, d.state.value.inbox.unread)
        d.go(Page.One("o1")); assertEquals(0, d.state.value.inbox.unread); assertEquals("""{"ids":["7"]}""", f.asked.single { it.second == "v1/inbox/read" }.third)
    }
    @Test fun `the lists load although the notes do not`() = runBlocking { val f = Fake(Role.charity, listOf(offer(Status.OFFERED))); f.answers["v1/inbox"] = Answer(503, "{}"); val d = desk(f); assertTrue(d.state.value.loaded); assertEquals(1, d.state.value.open.size); assertEquals(Inbox(), d.state.value.inbox) }
}

class WhoTest {
    @Test fun `a role that the app does not know is sent to the web`() = runBlocking {
        val f = Fake(); f.answers["v1/me"] = Answer(200, """{"id":"a","name":"Sample","role":"applicant","country":"GB","mustChange":false,"now":"2026-12-23T12:00:00.000Z"}"""); val d = desk(f)
        assertEquals(Phase.SIGNED_OUT, d.state.value.phase); assertEquals(Words(Lang.en)("onTheWeb"), d.state.value.note)
    }
    @Test fun `practice and a missing place are read`() {
        val plain = json.encodeToJsonElement(Me.serializer(), me(Role.donor)).jsonObject; assertNull(json.decodeFromJsonElement(Me.serializer(), plain).practice)
        val x = json.decodeFromJsonElement(Me.serializer(), kotlinx.serialization.json.JsonObject(plain + mapOf("practice" to json.parseToJsonElement("""{"partners":["p1"]}"""), "noPlace" to json.parseToJsonElement("true")))); assertEquals(listOf("p1"), x.practice!!.partners); assertTrue(x.noPlace)
    }
    @Test fun `an offer without a destination never borrows the name of another place`() {
        val several = place.copy(several = Place.Several("charity")); val st = State(Lang.en, me = me(Role.dispatcher).copy(place = several, parties = mapOf("receiver" to "Canalside Pantry")))
        assertEquals("", st.receiver(offer(Status.ON_HOLD).copy(receiverId = null))); assertEquals("Canalside Pantry", st.receiver(offer(Status.OFFERED)))
    }
}

/** What the real API answered, saved for the iPhone app. Both apps read the same file. */
class ContractTest {
    @Serializable private class Saved(val role: Role, val me: Me, val open: List<Offer>, val closed: List<Offer>, val one: Offer?, val mine: List<String>, val colleague: List<String>, val totals: List<DayTotal>?)
    @Test fun `every answer of the API is read, and the lists agree with the server`() {
        val all = json.decodeFromString(kotlinx.serialization.builtins.ListSerializer(Saved.serializer()), resource("london.json")); assertEquals(Role.entries.size, all.size)
        val signed = all.flatMap { it.closed }.filter { it.status == Status.RECEIVED }; assertTrue(signed.isNotEmpty()); for (o in signed) { assertNotNull(o.arrival); assertEquals(o.carried.map { it.line.lineId }.toSet(), o.receipt!!.lines!!.keys) }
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
