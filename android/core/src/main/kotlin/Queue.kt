package app.stillwarm.core

import java.io.File
import java.io.IOException
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer

/** An offer that the server has not taken yet. The key is made once, on the phone. The server uses it to keep a repeated send only once.
 *  Only a written message can wait here. An approval, or any other step, is never stored and sent later. */
@Serializable data class Waiting(val key: String = UUID.randomUUID().toString(), val message: String, val writtenAt: Long, val attempts: Int = 0, val notBefore: Long = writtenAt, val refused: Boolean = false) {
    @Serializable private class Body(val clientKey: String, val message: String, val photos: List<String>)
    fun body(): String = json.encodeToString(Body.serializer(), Body(key, message, emptyList()))
}

/** Encrypts and decrypts with a key that never leaves the phone. */
interface Sealer { fun seal(plain: ByteArray): ByteArray; fun open(sealed: ByteArray): ByteArray }

/** A small encrypted file. It is written beside the old one and then moved over it, so a crash leaves one of the two whole. */
class SealedFile(private val file: File, private val sealer: Sealer) {
    fun read(): ByteArray? = if (file.exists()) sealer.open(file.readBytes()) else null
    fun write(plain: ByteArray?) {
        if (plain == null) { file.delete(); return }
        file.parentFile?.mkdirs()
        val next = File(file.path + ".next"); next.outputStream().use { it.write(sealer.seal(plain)); it.fd.sync() }
        if (!next.renameTo(file)) throw IOException("Could not replace ${file.name}")
    }
}

interface Shelf { fun all(): List<Waiting>; fun put(items: List<Waiting>) }
class MemoryShelf : Shelf { private var items = emptyList<Waiting>(); override fun all() = items; override fun put(items: List<Waiting>) { this.items = items } }
class SealedShelf(private val file: SealedFile) : Shelf {
    private val kind = ListSerializer(Waiting.serializer())
    init { all() } // a queue that cannot be read must be known now, not after somebody has written an offer
    override fun all(): List<Waiting> = file.read()?.let { json.decodeFromString(kind, it.decodeToString()) } ?: emptyList()
    override fun put(items: List<Waiting>) = file.write(json.encodeToString(kind, items).encodeToByteArray())
}

/** Empties the shelf in the order it was filled. An offer leaves the phone only after the server has taken it. */
class Queue(private val shelf: Shelf, private val api: Api, private val now: () -> Instant) {
    private val change = Mutex()
    private val sending = Mutex()
    fun all(): List<Waiting> = shelf.all()
    suspend fun add(w: Waiting) = change.withLock { shelf.put(shelf.all() + w) }
    suspend fun remove(key: String) = change.withLock { shelf.put(shelf.all().filter { it.key != key }) }
    private suspend fun replace(w: Waiting) = change.withLock { shelf.put(shelf.all().map { if (it.key == w.key) w else it }) }

    /** Two calls at once take turns, so an offer is never on its way twice. Returns false when the session is over. */
    suspend fun send(): Boolean = sending.withLock {
        for (w in shelf.all()) {
            val at = now().toEpochMilli(); if (w.refused || w.notBefore > at) continue
            val status = try { api.submit(w.body()).status } catch (_: IOException) { 0 }
            when (status) {
                in 200..299 -> remove(w.key)
                401 -> return@withLock false
                0, 408, 429, in 500..599 -> { val n = w.attempts + 1; replace(w.copy(attempts = n, notBefore = at + wait(n))) }
                else -> replace(w.copy(attempts = w.attempts + 1, refused = true)) // sending it again will not help, so a person must look
            }
        }
        true
    }
    /** After a reconnect, whatever is waiting may go at once. */
    suspend fun hurry() = change.withLock { shelf.put(shelf.all().map { it.copy(notBefore = 0) }) }
    companion object { /** 5, 10, 20 seconds and so on, up to 10 minutes. */ fun wait(attempts: Int): Long = minOf(600_000L, 5_000L shl (minOf(attempts, 10) - 1)) }
}
