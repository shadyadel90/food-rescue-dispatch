package app.stillwarm

import android.graphics.Bitmap
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.semantics.getOrNull
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.hasTestTag
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isEnabled
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithTag
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextInput
import androidx.test.platform.app.InstrumentationRegistry
import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Whole runs in the real app on an emulator, touched the way a person would. Each step can leave a picture of the screen. */
@OptIn(ExperimentalTestApi::class)
class RunTest {
    @get:Rule val app = createAndroidComposeRule<MainActivity>()
    private val phone = InstrumentationRegistry.getInstrumentation()
    private val args = InstrumentationRegistry.getArguments()

    /** Runs one story. When it stops, the picture and the words of the last screen say where. */
    private fun story(name: String, run: () -> Unit) = try {
        see("lang"); if (app.onAllNodes(hasText("English")).fetchSemanticsNodes().isNotEmpty()) tap("lang") // the language of the last story is kept
        run()
    } catch (e: org.junit.AssumptionViolatedException) { throw e } catch (e: Throwable) {
        runCatching { shot("stopped-$name") }
        val words = runCatching { app.onAllNodes(hasText("", substring = true)).fetchSemanticsNodes().mapNotNull { it.config.getOrNull(SemanticsProperties.Text)?.joinToString(" ") { t -> t.text } } }.getOrDefault(emptyList())
        // A password that is still typed means the form was never sent. An empty one means the server did not answer. Only its length is told.
        val typed = runCatching { app.onAllNodesWithTag("password").fetchSemanticsNodes().firstOrNull()?.config?.getOrNull(SemanticsProperties.EditableText)?.text?.length }.getOrNull()
        throw AssertionError("$name stopped at: ${words.joinToString(" | ")}${typed?.let { " | password letters: $it" } ?: ""} | the app is ${runCatching { app.activity.lifecycle.currentState.name }.getOrDefault("gone")} and knows: ${runCatching { app.activity.home.desk.state.value.run { "$phase, busy $busy, error $error, note $note" } }.getOrDefault("nothing")}", e)
    }
    private fun see(tag: String) = app.waitUntilAtLeastOneExists(hasTestTag(tag), 30_000)
    private fun wait(tag: String, millis: Long = 30_000) = app.waitUntilAtLeastOneExists(hasTestTag(tag) and isEnabled(), millis)
    /** Taps a thing that has come to rest, as a person does. The keyboard slides in after typing and moves the page, and a tap in that moment lands beside it. */
    private fun SemanticsNodeInteraction.tap() {
        var was: Any? = null // it is scrolled to each time, because the page scrolls back to the field while the keyboard slides
        app.waitUntil(30_000) { runCatching { performScrollTo() }; val now = runCatching { fetchSemanticsNode().boundsInWindow }.getOrNull(); val rests = now != null && now == was; was = now; if (!rests) Thread.sleep(150); rests }
        performClick()
    }
    private fun tap(tag: String) { wait(tag); app.onAllNodesWithTag(tag).onFirst().tap() }
    /** On a slow emulator the first press after a cold start can be lost. A person presses again when nothing happens, and so does this. */
    private fun tapUntil(tag: String, next: String) {
        val button = hasTestTag(tag) and isEnabled(); wait(tag)
        for (i in 1..3) { if (has(next)) break; if (app.onAllNodes(button).fetchSemanticsNodes().isNotEmpty()) app.onAllNodes(button).onFirst().tap(); val end = System.currentTimeMillis() + 10_000; while (!has(next) && System.currentTimeMillis() < end) Thread.sleep(150) }
        wait(next)
    }
    private fun tapText(text: String) { val m = hasText(text, substring = true); app.waitUntilAtLeastOneExists(m, 30_000); app.onAllNodes(m).onFirst().tap() }
    private fun type(tag: String, text: String) { wait(tag); app.onNodeWithTag(tag).performTextInput(text) }
    private fun has(tag: String) = app.onAllNodesWithTag(tag).fetchSemanticsNodes().isNotEmpty()
    private fun title(): String = app.onAllNodesWithTag("title").onFirst().fetchSemanticsNode().config.getOrNull(SemanticsProperties.Text)!!.joinToString { it.text }
    private fun waitTitle(text: String) = app.waitUntil(30_000) { runCatching { title() == text }.getOrDefault(false) }
    private fun shot(name: String) {
        app.waitForIdle(); phone.waitForIdleSync(); Thread.sleep(500)
        val dir = File(phone.targetContext.getExternalFilesDir(null), "shots").apply { mkdirs() }
        phone.uiAutomation.takeScreenshot().run { File(dir, "$name.png").outputStream().use { compress(Bitmap.CompressFormat.PNG, 100, it) } }
    }
    private fun be(who: String) { if (!has("as.$who")) { if (has("sample")) tap("sample") else { while (has("back")) { tap("back"); app.waitForIdle() }; tap("tab.MORE"); tapText("Be someone else"); app.waitUntil(30_000) { has("sample") || has("as.$who") }; if (has("sample")) tap("sample") } }; tap("as.$who"); wait("tab.OFFERS") }
    /** Answers every question that is left as a careful donor would. */
    private fun answerAll(shots: Boolean = false) {
        var n = 0
        while (true) {
            app.waitUntil(30_000) { listOf("answer.no", "next", "pick.chilled", "confirm").any(::has) }; if (has("confirm")) return
            val question = title(); check(n++ < 25) { "Stuck at $question" }
            when {
                has("pick.chilled") -> { if (shots) shot("04-kept"); tap("pick.chilled") }
                has("answer.no") -> tap(if (question == "Is it wrapped?") "answer.yes" else "answer.no")
                has("temp") -> { type("temp", "4"); tap("read.0"); if (shots) shot("05-temperature"); tap("next") }
                has("label.use_by") -> { tap("label.use_by"); tap("date.more"); if (shots) shot("07-label"); tap("next") }
                has("day.yes") -> { tap("day.yes"); repeat(5) { tap("time.less") }; if (shots) shot("06-made"); tap("next") }
                has("allergen.gluten_wheat") -> { tap("allergen.celery"); if (shots) shot("08-allergens"); tap("next") }
                else -> { type("number", "0"); tap("next") }
            }
            app.waitUntil(30_000) { has("confirm") || runCatching { title() != question }.getOrDefault(false) }
        }
    }

    @Test fun sampleRun() = story("sampleRun") {
        shot("01-start"); be("donor"); shot("02-donor-home")
        tap("new"); type("message", "14 boxes of lentil soup, cooked today, sealed, in the fridge"); shot("03-write"); tap("send")
        answerAll(shots = true); shot("09-check"); tap("confirm"); app.waitUntil(30_000) { !has("confirm") }; shot("10-donor-ruling")
        be("dispatcher"); shot("11-dispatcher-home"); tapText("14 boxes"); wait("back"); shot("12-dispatcher")
        assertTrue("Nothing may leave before a person approves", app.onAllNodes(hasText("Pickup approved")).fetchSemanticsNodes().isEmpty())
        if (has("approve")) { tap("approve"); app.waitUntil(30_000) { !has("approve") } }
        be("charity"); tapText("20 boxes"); wait("accept"); shot("13-charity"); tap("accept"); app.waitUntil(30_000) { !has("accept") }
        be("volunteer"); shot("14-volunteer-home"); tapText("Waiting for a volunteer"); wait("claim"); shot("15-trip"); tap("claim"); wait("typed"); shot("16-handover")
        type("typed", "0000"); tap("torn.no"); tap("spoiled.no"); tap("handover"); app.waitUntil(30_000) { app.onAllNodes(hasText("Tries left", substring = true)).fetchSemanticsNodes().isNotEmpty() }; shot("17-wrong-code")
        be("donor"); tapText("At the donor"); app.waitUntil(30_000) { code().length == 4 }; shot("18-code"); val code = code()
        be("volunteer"); tapText("At the donor"); type("typed", code); tap("torn.no"); tap("spoiled.no"); tap("handover"); app.waitUntil(30_000) { !has("handover") }; wait("arrivalTyped"); shot("19-arrive")
        be("charity"); tap("inbox"); wait("note.receive"); shot("20-your-turn"); tap("note.receive"); app.waitUntil(30_000) { code().length == 4 }; shot("21-arrival-code"); val second = code()
        be("volunteer"); tapText("Going to the charity"); type("arrivalTyped", second); tap("arrive"); app.waitUntil(30_000) { !has("arrive") }
        be("charity"); tapText("Going to the charity"); wait("received"); tap("rec.l1.less"); tap("why.l1.damaged"); shot("22-receipt"); tap("received"); waitTitle("Received"); shot("23-received")
    }
    private fun code(): String = app.onAllNodesWithTag("code").fetchSemanticsNodes().firstOrNull()?.config?.getOrNull(SemanticsProperties.ContentDescription)?.joinToString("")?.filter(Char::isDigit) ?: ""

    @Test fun arabicRunsFromTheRight() = story("arabicRunsFromTheRight") {
        if (has("sample")) tap("sample"); wait("lang"); tap("lang"); wait("as.donor"); shot("24-ar-start"); tap("as.donor"); wait("new", 90_000); shot("25-ar-donor-home")
        tap("new"); type("message", "عندي ٣٠ رغيف فينو سادة، مخبوزين النهارده الساعة ستة الصبح ومتغلفين"); tap("send"); app.waitUntil(30_000) { has("answer.no") || has("next") }; shot("26-ar-question")
    }

    /** The same run against the real API and its database, which the workflow starts beside the emulator. */
    @Test fun realServer() = story("realServer") {
        val password = args.getString("password"); assumeTrue("No server", !password.isNullOrEmpty() && BuildConfig.SERVER.isNotEmpty())
        fun signIn(who: String) { type("branch", "london"); type("login", "$who-gb"); type("password", password!!); tapUntil("signIn", "tab.OFFERS") }
        fun out() { while (has("back")) { tap("back"); app.waitForIdle() }; tap("tab.MORE"); tapText("Sign out"); see("signIn") }
        see("signIn"); shot("30-real-sign-in"); signIn("donor"); wait("new"); shot("31-real-donor"); tap("new"); type("message", "31 plain sourdough loaves, baked at 6 this morning, wrapped"); tap("send"); wait("back")
        while (true) { app.waitUntil(30_000) { has("answer.no") || has("allergen.gluten_wheat") || has("confirm") }; if (has("confirm")) break; val q = title(); if (has("allergen.gluten_wheat")) { tap("allergen.gluten_wheat"); tap("next") } else tap("answer.no"); app.waitUntil(30_000) { has("confirm") || runCatching { title() != q }.getOrDefault(false) } }
        tap("confirm"); waitTitle("Ready to go"); out()
        signIn("charity"); app.waitForIdle(); assertEquals("The charity sees nothing before the approval", 0, app.onAllNodes(hasText("31 pieces", substring = true)).fetchSemanticsNodes().size); out()
        signIn("dispatcher"); tapText("31 pieces"); wait("approve"); shot("32-real-dispatcher"); tap("approve"); app.waitUntil(30_000) { !has("approve") }; out()
        signIn("charity"); tapText("31 pieces"); tap("accept"); app.waitUntil(30_000) { !has("accept") }; out()
        signIn("volunteer"); tapText("31 pieces"); tap("claim"); wait("typed"); out()
        signIn("donor"); tapText("31 pieces"); app.waitUntil(30_000) { code().length == 4 }; val code = code(); shot("33-real-code"); out()
        signIn("volunteer"); tapText("31 pieces"); type("typed", code); tap("torn.no"); tap("spoiled.no"); tap("handover"); app.waitUntil(30_000) { !has("handover") }; out()
        signIn("charity"); tapText("31 pieces"); app.waitUntil(30_000) { code().length == 4 }; val second = code(); shot("35-real-arrival-code"); out()
        signIn("volunteer"); tapText("31 pieces"); type("arrivalTyped", second); tap("arrive"); app.waitUntil(30_000) { !has("arrive") }; out()
        signIn("charity"); tapText("31 pieces"); tap("received"); waitTitle("Received"); shot("36-real-received"); out()
    }
}
