package app.stillwarm.core

import java.io.IOException
import java.net.URLEncoder
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.serialization.DeserializationStrategy
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

data class Answer(val status: Int, val body: String, val trace: String? = null)
/** One request to the API. The real server, the sample inside the app and the tests each have their own. Throws IOException when no answer came. */
fun interface Server { suspend fun send(method: String, path: String, token: String?, body: String?): Answer }

class HttpServer(base: String, private val client: OkHttpClient = OkHttpClient.Builder().callTimeout(30, TimeUnit.SECONDS).build()) : Server {
    private val base = base.trimEnd('/')
    override suspend fun send(method: String, path: String, token: String?, body: String?): Answer {
        val request = Request.Builder().url("$base/$path").method(method, (body ?: if (method == "GET") null else "").let { it?.toRequestBody("application/json".toMediaType()) })
        if (token != null) request.header("Authorization", "Bearer $token")
        return suspendCancellableCoroutine { go ->
            val call = client.newCall(request.build()); go.invokeOnCancellation { call.cancel() }
            call.enqueue(object : Callback {
                override fun onFailure(call: Call, e: IOException) { if (go.isActive) go.resumeWithException(e) }
                override fun onResponse(call: Call, response: Response) { val got = runCatching { response.use { Answer(it.code, it.body?.string().orEmpty(), it.header("x-trace-id")) } }; if (go.isActive) got.fold({ go.resume(it) }, { go.resumeWithException(it) }) }
            })
        }
    }
}

/** `code` is the server's own word for what went wrong. "offline" means that no answer came at all. */
class ApiError(val code: String, val status: Int = 0, val trace: String? = null, val offer: Offer? = null,
    /** What the arrival check stopped, when somebody signs for food that came too late. */
    val stopped: List<Offer.Report.Result> = emptyList(),
) : Exception(code) {
    val isOffline get() = code == "offline"
    val endsSession get() = status == 401
}

class Api(private val server: Server, var token: String? = null) {
    @Serializable data class Page(val offers: List<Offer>, val next: String? = null, val now: String)
    @Serializable private class Refusal(val error: String? = null, val offer: Offer? = null, val detail: JsonElement? = null)
    @Serializable private class One(val offer: Offer)
    @Serializable private class Token(val token: String)
    @Serializable private class Code(val code: String)
    @Serializable private class Totals(val totals: List<DayTotal>)
    @Serializable private class People(val people: List<Account>)
    @Serializable private class Branches(val branches: List<Branch>)
    @Serializable private class Password(val password: String)

    private suspend fun raw(method: String, path: String, body: JsonElement? = null, auth: Boolean = true): Answer {
        val a = try { server.send(method, path, if (auth) token else null, body?.toString()) } catch (_: IOException) { throw ApiError("offline") }
        if (a.status in 200..299) return a
        val no = runCatching { json.decodeFromString(Refusal.serializer(), a.body) }.getOrNull()
        throw ApiError(no?.error ?: "other", a.status, a.trace, no?.offer, stopped(no?.detail))
    }
    /** Other refusals have other details, so what does not read as results is no result. */
    private fun stopped(detail: JsonElement?): List<Offer.Report.Result> = runCatching { json.decodeFromJsonElement(ListSerializer(Offer.Report.Result.serializer()), detail!!.jsonObject.getValue("results")) }.getOrDefault(emptyList())
    private suspend fun <T> call(kind: DeserializationStrategy<T>, method: String, path: String, body: JsonElement? = null, auth: Boolean = true): T {
        val a = raw(method, path, body, auth)
        return runCatching { json.decodeFromString(kind, a.body) }.getOrElse { throw ApiError("other", a.status, a.trace) }
    }
    private fun text(vararg xs: Pair<String, String>): JsonObject = buildJsonObject { xs.forEach { (k, v) -> put(k, v) } }
    private fun enc(s: String) = URLEncoder.encode(s, "UTF-8")

    suspend fun signIn(branch: String, login: String, password: String): String = call(Token.serializer(), "POST", "v1/sessions", text("branch" to branch, "login" to login, "password" to password), auth = false).token
    /** "web" means a role that this app does not know, such as somebody who has asked to join. */
    suspend fun me(): Me {
        val a = raw("GET", "v1/me")
        val role = runCatching { json.parseToJsonElement(a.body).jsonObject.getValue("role").jsonPrimitive.content }.getOrNull()
        if (role != null && Role.entries.none { it.name == role }) throw ApiError("web", a.status, a.trace)
        return runCatching { json.decodeFromString(Me.serializer(), a.body) }.getOrElse { throw ApiError("other", a.status, a.trace) }
    }
    suspend fun changePassword(old: String, fresh: String) { raw("POST", "v1/me/password", text("old" to old, "fresh" to fresh)) }
    suspend fun offers(closed: Boolean = false, before: String? = null): Page = call(Page.serializer(), "GET", "v1/offers?state=${if (closed) "closed" else "open"}${before?.let { "&before=${enc(it)}" } ?: ""}")
    suspend fun offer(id: String, lang: Lang): Offer = call(One.serializer(), "GET", "v1/offers/${enc(id)}?lang=$lang").offer
    suspend fun run(c: Command, id: String, seen: Int, lang: Lang): Offer = call(One.serializer(), "POST", "v1/offers/${enc(id)}/commands?lang=$lang", c.body(seen)).offer
    suspend fun code(id: String): String = call(Code.serializer(), "GET", "v1/offers/${enc(id)}/handover-code").code
    suspend fun arrivalCode(id: String): String = call(Code.serializer(), "GET", "v1/offers/${enc(id)}/arrival-code").code
    suspend fun inbox(): Inbox = call(Inbox.serializer(), "GET", "v1/inbox")
    suspend fun readNotes(ids: List<String>): Inbox = call(Inbox.serializer(), "POST", "v1/inbox/read", buildJsonObject { put("ids", JsonArray(ids.map { JsonPrimitive(it) })) })
    suspend fun totals(days: Int = 14): List<DayTotal> = call(Totals.serializer(), "GET", "v1/totals?days=$days").totals
    suspend fun submit(body: String): Answer = server.send("POST", "v1/offers", token, body)

    // What an admin manages. Anyone else is refused by the server.
    suspend fun people(): List<Account> = call(People.serializer(), "GET", "v1/admin/people").people
    suspend fun branches(): List<Branch> = call(Branches.serializer(), "GET", "v1/admin/branches").branches
    /** The answer holds a password that is shown once. */
    suspend fun addPerson(name: String, login: String, role: Role, branch: String): String = call(Password.serializer(), "POST", "v1/admin/people", text("name" to name, "login" to login, "role" to role.name, "branch" to branch)).password
    suspend fun newPassword(id: String): String = call(Password.serializer(), "POST", "v1/admin/people/${enc(id)}/password").password
    suspend fun setClosed(id: String, closed: Boolean) { raw("PATCH", "v1/admin/people/${enc(id)}", buildJsonObject { put("closed", closed) }) }
}
