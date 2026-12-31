package app.stillwarm.ui

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import app.stillwarm.core.*
import app.stillwarm.core.Page
import app.stillwarm.core.State
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** What a screen may touch: the state it draws, and the desk that changes it. */
class Ui(val desk: Desk, val st: State, private val scope: CoroutineScope) {
    val w = st.words
    val f = st.formats
    fun go(work: suspend Desk.() -> Unit) { scope.launch { desk.work() } }
    fun open(page: Page) = go { go(page) }
    fun back() { desk.back() }
}

@Composable fun Look(lang: Lang, font: FontFamily, still: Boolean, dark: Boolean = isSystemInDarkTheme(), content: @Composable () -> Unit) =
    CompositionLocalProvider(LocalPalette provides if (dark) Dark else Light, LocalFont provides font, LocalStill provides still, LocalLayoutDirection provides if (lang == Lang.ar) LayoutDirection.Rtl else LayoutDirection.Ltr, content = content)

@Composable fun App(desk: Desk, st: State, scope: CoroutineScope) {
    val ui = Ui(desk, st, scope)
    CompositionLocalProvider(LocalBanner provides if (st.me?.practice != null) st.words("practice.here") else null) { Turn(ui, { x -> x.st.let { s -> listOf(s.phase, s.tab, s.pages, s.offer?.status, s.form != null, s.form?.at, s.lang, s.loaded) } }) { x ->
        when (x.st.phase) {
            Phase.STARTING -> Screen(null, "", middle = true) { Spinner() }
            Phase.SIGNED_OUT -> x.SignIn()
            Phase.CHOOSE_PASSWORD -> x.Password(null)
            Phase.READY -> when (val page = x.st.pages.lastOrNull()) {
                null -> x.Tabs()
                Page.Write -> x.Write()
                is Page.One -> x.OneOffer()
                Page.Password -> x.Password(x::back)
                Page.Totals -> x.Totals()
                Page.People -> x.People()
                is Page.Person -> x.Person(page.id)
                Page.AddPerson -> x.AddPerson()
                Page.Notes -> x.Notes()
            }
        }
    } }
}

private val plainKeys = KeyboardOptions(capitalization = KeyboardCapitalization.None, autoCorrectEnabled = false, imeAction = ImeAction.Next)
private val secretKeys = KeyboardOptions(keyboardType = KeyboardType.Password, autoCorrectEnabled = false, imeAction = ImeAction.Done)

@Composable fun Ui.SignIn() {
    var picking by rememberSaveable { mutableStateOf(!desk.hasServer) }
    var branch by rememberSaveable { mutableStateOf("") }; var login by rememberSaveable { mutableStateOf("") }; var password by remember { mutableStateOf("") }
    fun enter() { go { signIn(branch, login, password) }; password = "" }
    val lang: @Composable () -> Unit = { QuietButton(if (st.lang == Lang.ar) "English" else "العربية", tag = "lang") { go { setLang(if (st.lang == Lang.ar) Lang.en else Lang.ar) } } }
    BackHandler(picking && desk.hasServer) { picking = false }
    if (picking) Screen(if (desk.hasServer) ({ picking = false }) else null, w("back"), actions = { lang() }) {
        Crate(); Gap(24); Title(w("samplePick")); Gap(8); Quiet(w("sampleHint")); if (!desk.hasServer) { Gap(8); Small(w("noServer"), align = androidx.compose.ui.text.style.TextAlign.Center) }; Gap(40)
        Notice(st.error, st.note)
        if (st.busy) Spinner() else Rows(listOf("donor", "dispatcher", "charity", "volunteer", "dispatcher2")) { who -> LinkRow(if (who == "dispatcher2") w("sampleSecond") else w("who.$who"), tag = "as.$who") { go { signInToSample(who) } } }
    } else Screen(null, "", actions = { MainButton(w("signIn"), !st.busy && branch.isNotBlank() && login.isNotBlank() && password.isNotEmpty(), "signIn", ::enter); QuietButton(w("sample"), !st.busy, "sample") { picking = true }; lang() }) {
        Gap(16); Title(w("name")); Gap(32)
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Notice(st.error, st.note)
            Field(branch, { branch = it }, w("branch"), tag = "branch", latin = true, keyboard = plainKeys); Small(w("branchHint"))
            Field(login, { login = it }, w("login"), tag = "login", latin = true, keyboard = plainKeys)
            Field(password, { password = it }, w("password"), tag = "password", secret = true, latin = true, keyboard = secretKeys, onDone = ::enter)
        }
    }
}

@Composable fun Ui.Password(onBack: (() -> Unit)?) {
    var old by remember { mutableStateOf("") }; var fresh by remember { mutableStateOf("") }; val send = { go { changePassword(old, fresh) } }
    Screen(onBack, w("back"), actions = { MainButton(w("choose"), !st.busy && old.isNotEmpty() && fresh.isNotEmpty(), onClick = send); if (onBack == null) QuietButton(w("signOut")) { desk.signOut() } }) {
        if (onBack == null) Gap(16); Title(w("choose")); Gap(8); Quiet(w("chooseHint")); Gap(32)
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) { Notice(st.error, st.note); Field(old, { old = it }, w("old"), secret = true, latin = true, keyboard = secretKeys, tag = "old"); Field(fresh, { fresh = it }, w("fresh"), secret = true, latin = true, keyboard = secretKeys, onDone = { send() }, tag = "fresh") }
    }
}

// The three places

@Composable private fun Ui.Bar() = BottomBar(listOf(Tab.OFFERS to (Glyph.Home to "offerTab"), Tab.CLOSED to (Glyph.Archive to "closedTab"), Tab.MORE to (Glyph.More to "moreTab")).map { (tab, x) -> Tabbed(x.first, w(x.second), "tab.${tab.name}", st.tab == tab) { desk.show(tab) } })

@Composable fun Ui.Tabs() = when (st.tab) { Tab.OFFERS -> Offers(); Tab.CLOSED -> Closed(); Tab.MORE -> More() }

@Composable private fun Ui.Offers() {
    val role = st.me?.role ?: Role.donor; val start = androidx.compose.ui.text.style.TextAlign.Start
    val write: @Composable ColumnScope.() -> Unit = { if (role == Role.donor) MainButton(w("newOffer"), st.canStore, "new") { open(Page.Write) } }
    if (!st.loaded) { Screen(null, "", middle = true, bar = { Bar() }, actions = { if (st.failed) MainButton(w("retry"), !st.busy, "retry") { go { tick() } } }) { if (st.failed) { Badge(Glyph.Offline, true); Gap(24); Title(w("failed")); Gap(8); Quiet(w("failedHint")); st.trace?.let { Gap(8); Small("${w("trace")} ${it.take(12)}") } } else { Spinner(); Gap(24); Title(w("loading")) } }; return }
    val none = st.mine.isEmpty() && st.others.isEmpty() && st.waiting.isEmpty() && st.inbox.unread == 0 && st.me?.noPlace != true
    Screen(null, "", middle = none, bar = { Bar() }, actions = write) {
        if (none) { Crate(); Gap(24); Title(w("title.$role")); Gap(8); Quiet(w(if (role == Role.admin) "emptyOthers" else "empty.$role")); if (!st.canStore && role == Role.donor) { Gap(16); Small(w("noStore")) }; return@Screen }
        Title(w("title.$role"), start); Gap(24)
        Column(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) {
            if (st.offline) Notice(w("offline", st.seenAt?.let { f.at(it, desk.now) } ?: "") + if (role == Role.donor && st.canStore) " " + w("offlineNew") else "", null)
            Notice(st.error, st.note)
            if (st.me?.noPlace == true) Notice(w("places.noPlace"), null)
            Rows(listOf(st.inbox.unread)) { n -> LinkRow(w("inbox.title"), end = if (n > 0) w("inbox.count", f.number(n)) else null, tag = "inbox") { open(Page.Notes) } }
            if (st.waiting.isNotEmpty()) { Small(w("queued", f.number(st.waiting.size))); Rows(st.waiting) { x -> LinkRow(x.message, if (x.refused) w("refused") else null, warn = true, arrow = x.refused, tag = "queued") { if (x.refused) go { remove(x, correct = true) } } }; Gap(12) }
            if (role != Role.admin) { Small(w("groups.$role.mine")); if (st.mine.isEmpty()) Card { Box(Modifier.padding(vertical = 20.dp)) { Txt(w("empty.$role"), type = Type.Row, color = c.quiet) } } else OfferRows(st.mine); Gap(12) }
            Small(w("groups.$role.others")); if (st.others.isEmpty()) Card { Box(Modifier.padding(vertical = 20.dp)) { Txt(w("emptyOthers"), type = Type.Row, color = c.quiet) } } else OfferRows(st.others)
        }
    }
}
@Composable private fun Ui.OfferRows(offers: List<Offer>) = Rows(offers) { o ->
    val held = o.status == Status.ON_HOLD || o.status == Status.BLOCKED || (o.status == Status.CLAIMED && o.handover?.locked == true)
    val state = if (o.status == Status.CLAIMED && o.handover?.locked == true) w("codeLocked") else w("status.${o.status}")
    LinkRow(o.shown.joinToString("\n") { f.named(it, o.handover?.counts?.get(it.lineId) ?: o.charity?.quantities?.get(it.lineId) ?: it.quantity) }.ifEmpty { w("notKnown") }, state + whereNow(o), f.at(o.capturedAt, desk.now), warn = held, tag = "offer.${o.status}") { open(Page.One(o.id)) }
}
/** The name of the place that a row is about, unless it is the person's own. */
private fun Ui.whereNow(o: Offer): String {
    val atSource = o.status.isDraft || o.status in setOf(Status.ON_HOLD, Status.BLOCKED, Status.IN_REVIEW, Status.CLAIMED)
    val own = if (atSource) Role.donor else Role.charity; val name = if (atSource) st.donor(o) else st.receiver(o)
    return if (st.me?.role == own || name.isEmpty()) "" else f.separator + name
}
/** What waits for the person, the newest first. A request to join is decided on the web. */
@Composable fun Ui.Notes() = Screen(::back, w("back"), actions = { if (st.inbox.unread > 0) QuietButton(w("inbox.all"), !st.busy, "readAll") { go { read() } } }) {
    Title(w("inbox.title"), androidx.compose.ui.text.style.TextAlign.Start); Gap(8); Quiet(w(if (st.inbox.notes.isEmpty()) "inbox.none" else "inbox.lead"), align = androidx.compose.ui.text.style.TextAlign.Start); Gap(24)
    if (st.inbox.notes.isNotEmpty()) Rows(st.inbox.notes) { n ->
        val about = n.offer; val more = listOfNotNull(if (n.read) null else w("inbox.fresh"), if (about == null) w("onTheWeb") else null).joinToString(f.separator)
        LinkRow(if (w.has("inbox.kinds.${n.kind}")) w("inbox.kinds.${n.kind}") else w("inbox.title"), more.ifEmpty { null }, f.at(n.at, desk.now), tag = "note.${n.kind}", arrow = about != null) { if (about != null) open(Page.One(about)) }
    }
}
@Composable private fun Ui.Closed() = Screen(null, "", middle = st.closed.isEmpty(), bar = { Bar() }) {
    if (st.closed.isEmpty()) { Crate(); Gap(24); Title(w("closed")); Gap(8); Quiet(w("emptyClosed")) } else { Title(w("closed"), androidx.compose.ui.text.style.TextAlign.Start); Gap(24); Notice(st.error, null); OfferRows(st.closed); if (st.older != null) { Gap(8); QuietButton(w("more")) { go { loadOlder() } } } }
}
@Composable private fun Ui.More() = Screen(null, "", bar = { Bar() }) {
    val me = st.me; val reader = me?.reader ?: "offline"; Title(w("settings"), androidx.compose.ui.text.style.TextAlign.Start); Gap(24)
    val rows = buildList<Triple<String, String?, () -> Unit>> {
        if (me?.role == Role.dispatcher || me?.role == Role.admin) add(Triple(w("totals"), null) { open(Page.Totals) }); if (me?.role == Role.admin) add(Triple(w("admin.tabs.people"), null) { open(Page.People) })
        add(Triple(w("language"), if (st.lang == Lang.ar) "العربية" else "English") { go { setLang(if (st.lang == Lang.ar) Lang.en else Lang.ar) } })
        if (st.sample) add(Triple(w("sampleSwitch"), w("who.${me?.role}")) { desk.signOut() }) else { add(Triple(w("changePassword"), null) { open(Page.Password) }); add(Triple(w("signOut"), me?.name) { desk.signOut() }) }
    }
    Rows(rows) { (text, end, open) -> LinkRow(text, end = end, onClick = open) }
    Gap(24); Small((if (st.sample) w("sampleOn") + ". " else "") + w("staged") + " " + w("reader.$reader"), Modifier.fillMaxWidth(), androidx.compose.ui.text.style.TextAlign.Center)
}

@Composable fun Ui.Write() {
    if (st.busy) { Screen(null, "", middle = true) { Spinner(); Gap(24); Title(w("wait")); Gap(8); Quiet(w("waitHint")) }; return }
    Screen(::back, w("back"), actions = { MainButton(w("next"), st.canStore && st.draft.isNotBlank(), "send") { go { submit() } } }) {
        Title(w("askLeft"), androidx.compose.ui.text.style.TextAlign.Start); Gap(24); Notice(st.error, st.note); if (st.error != null) Gap(12)
        Field(st.draft, desk::write, "", w("askHint"), "message", lines = 4)
        if (!st.canStore) { Gap(12); Small(w("noStore"), Modifier.fillMaxWidth()) }
    }
}

@Composable fun Ui.Totals() = Screen(::back, w("back")) {
    Title(w("totals"), androidx.compose.ui.text.style.TextAlign.Start); Gap(24)
    for ((day, all) in st.totals.groupBy { it.day }.toSortedMap(reverseOrder())) {
        fun sum(vararg s: Status) = f.number(all.filter { it.status in s }.sumOf { it.n })
        Small(f.plainDate(day), Modifier.fillMaxWidth()); Gap(8)
        Rows(listOf(w("offers") to f.number(all.sumOf { it.n }), w("totalsReceived") to sum(Status.RECEIVED), w("stopped") to sum(Status.BLOCKED), w("turned") to sum(Status.DECLINED, Status.REJECTED, Status.EXPIRED, Status.CANCELLED), w("open") to f.number(all.filter { !it.status.isClosed }.sumOf { it.n }))) { (k, v) -> Fact(k, v) }; Gap(24)
    }
}

// What an admin needs away from a desk

@Composable fun Ui.People() = Screen(::back, w("back"), actions = { MainButton(w("admin.addPerson")) { open(Page.AddPerson) } }) {
    Title(w("admin.title.people"), androidx.compose.ui.text.style.TextAlign.Start); Gap(24); Notice(st.error, null)
    Rows(st.people) { p -> LinkRow(p.name + if (p.you) " (${w("admin.you")})" else "", listOfNotNull(w("who.${p.role}"), st.branches.find { it.path == p.branch }?.code ?: w("admin.area"), if (p.closed) w("admin.closed") else if (p.mustChange) w("admin.waiting") else null).joinToString(f.separator), arrow = !p.you) { if (!p.you) open(Page.Person(p.id)) } }
}
@Composable private fun Ui.SecretCard() { val s = st.secret ?: return; Card { Column(Modifier.padding(vertical = 20.dp), Arrangement.spacedBy(8.dp)) { Small(w("admin.secret", s.login)); androidx.compose.foundation.text.selection.SelectionContainer { Txt(s.password, type = Type.Title) }; Small(w("admin.secretHint")) } }; Gap(16) }
@Composable fun Ui.Person(id: String) {
    val p = st.people.find { it.id == id } ?: return; var sure by remember { mutableStateOf(false) }
    Box { Screen(::back, w("back"), actions = { MainButton(w("admin.newPassword"), !st.busy) { go { newPassword(p) } }; QuietButton(w(if (p.closed) "admin.open" else "admin.close"), !st.busy) { if (p.closed) go { setClosed(p, false) } else sure = true } }) { Title(p.name); Gap(24); Notice(st.error, null); SecretCard(); Rows(listOf(w("admin.login") to (p.login ?: ""), w("admin.role") to w("who.${p.role}"))) { (k, v) -> Fact(k, v) } }
        if (sure) Sure(w("admin.closeSure"), w("admin.keep"), w("admin.close"), { sure = false }) { sure = false; go { setClosed(p, true) } } }
}
@Composable fun Ui.AddPerson() {
    var name by rememberSaveable { mutableStateOf("") }; var login by rememberSaveable { mutableStateOf("") }; var role by rememberSaveable { mutableStateOf(Role.volunteer) }; var branch by rememberSaveable { mutableStateOf(st.branches.firstOrNull()?.path ?: "") }
    val done = st.secret != null; val area = st.me?.branch?.takeIf { role == Role.admin }
    Screen(::back, w("back"), actions = { if (done) MainButton(w("done"), onClick = ::back) else MainButton(w("admin.addPerson"), !st.busy && name.isNotBlank() && login.isNotBlank() && branch.isNotEmpty()) { go { addPerson(name, login, role, branch) } } }) {
        Title(w("admin.addPerson")); Gap(24); Notice(st.error, null); SecretCard(); if (done) return@Screen
        Column(verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Field(name, { name = it }, w("admin.name")); Field(login, { login = it }, w("admin.login"), latin = true, keyboard = plainKeys); Small(w("admin.loginHint"))
            Small(w("admin.role")); Rows(Role.entries) { r -> ChoiceRow(w("who.$r"), role == r) { role = r } }
            Small(w("admin.branch")); Rows(st.branches.map { it.path to (it.code ?: it.path) } + listOfNotNull(area?.let { it to w("admin.area") })) { (path, code) -> ChoiceRow(code, branch == path) { branch = path } }
        }
    }
}
