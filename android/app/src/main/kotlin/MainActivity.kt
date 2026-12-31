package app.stillwarm

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Bundle
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import app.stillwarm.core.Desk
import app.stillwarm.core.HttpServer
import app.stillwarm.core.Lang
import app.stillwarm.core.SealedFile
import app.stillwarm.core.SealedShelf
import app.stillwarm.core.Sealer
import app.stillwarm.core.Server
import app.stillwarm.core.Services
import app.stillwarm.ui.App
import app.stillwarm.ui.Look
import java.io.File
import java.net.URI
import java.security.KeyStore
import java.util.Locale
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Holds the sample, so that a person who changes role finds the same offers. It is made only when somebody asks for it. */
class StillwarmApp : Application() { val sample by lazy { SampleWeb(this) } }

/** AES with a key in the phone's keystore. The key cannot be read out, not even by this app. */
class KeystoreSealer(private val alias: String = "stillwarm.files") : Sealer {
    private val key: SecretKey by lazy {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        store.getKey(alias, null) as? SecretKey ?: KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
            init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).setKeySize(256).build()); generateKey()
        }
    }
    /** Makes the key, or finds it. */
    fun ready() = check(key.algorithm.isNotEmpty())
    private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")
    override fun seal(plain: ByteArray): ByteArray = cipher().run { init(Cipher.ENCRYPT_MODE, key); iv + doFinal(plain) }
    override fun open(sealed: ByteArray): ByteArray = cipher().run { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, 12)); doFinal(sealed, 12, sealed.size - 12) }
}

/** Only in a debug build: which request went out and when its answer came. Never what was in it. */
private fun told(real: Server) = Server { method, path, token, body ->
    val at = System.nanoTime(); val what = "$method ${path.substringBefore('?')}"
    Log.i("Stillwarm", "$what went out")
    try { real.send(method, path, token, body).also { Log.i("Stillwarm", "$what ${it.status} after ${(System.nanoTime() - at) / 1_000_000} ms") } } catch (e: java.io.IOException) { Log.i("Stillwarm", "$what no answer, ${e.javaClass.simpleName}"); throw e }
}

class Home(app: Application) : AndroidViewModel(app) {
    private val files = File(app.noBackupFilesDir, "stillwarm")
    private val sealer = KeystoreSealer()
    private val session = SealedFile(File(files, "session"), sealer)
    private val settings = app.getSharedPreferences("settings", Context.MODE_PRIVATE)
    /** What the person chose before, or Arabic on an Arabic phone, or English. */
    private val lang = settings.getString("lang", null)?.let { runCatching { Lang.valueOf(it) }.getOrNull() } ?: if (Locale.getDefault().language == "ar") Lang.ar else Lang.en
    val desk = Desk(Services(
        server = BuildConfig.SERVER.takeIf { it.isNotEmpty() }?.also { check(URI(it).run { scheme == "https" || (BuildConfig.DEBUG && host in setOf("10.0.2.2", "localhost")) }) { "stillwarm.server needs an https address" } }?.let { url -> HttpServer(url).let { real -> if (BuildConfig.DEBUG) told(real) else real } },
        sample = { country -> (app as StillwarmApp).sample.of(country) },
        saveToken = { t -> runCatching { session.write(t?.encodeToByteArray()) } }, token = { runCatching { session.read()?.decodeToString() }.getOrNull() },
        shelf = { user -> SealedShelf(SealedFile(File(files, "queue-${user.filter { it.isLetterOrDigit() || it == '-' }}"), sealer)) },
        saveLang = { settings.edit().putString("lang", it.name).apply() },
        prepare = { withContext(Dispatchers.IO) { runCatching { sealer.ready() } } },
    ), lang)
    init { viewModelScope.launch { desk.start() } }
}

private val readex = FontFamily(Font(R.font.readex_pro_regular), Font(R.font.readex_pro_medium, FontWeight.Medium))

class MainActivity : ComponentActivity() {
    internal val home by viewModels<Home>() // the emulator test compares what the app knows with what it draws

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val still = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        setContent {
            val st by home.desk.state.collectAsState(Dispatchers.Main.immediate) // news comes from any thread, and a page that hears it off the main one can miss it and stay as it was
            BackHandler { if (!home.desk.back()) finish() }
            Look(st.lang, readex, still) { App(home.desk, st, home.viewModelScope) }
        }
        // Looks for news every ten seconds while the app is in front, as the web app does.
        lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.STARTED) { while (true) { delay(10_000); home.desk.tick() } } }
        lifecycleScope.launch { repeatOnLifecycle(Lifecycle.State.STARTED) { watchNetwork() } }
    }
    private suspend fun watchNetwork() {
        val net = getSystemService(ConnectivityManager::class.java)
        val back = object : ConnectivityManager.NetworkCallback() { override fun onAvailable(network: Network) { home.viewModelScope.launch { home.desk.reconnected() } } }
        net.registerDefaultNetworkCallback(back)
        try { kotlinx.coroutines.awaitCancellation() } finally { net.unregisterNetworkCallback(back) }
    }
}
