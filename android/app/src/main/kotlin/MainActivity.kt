package app.stillwarm

import android.app.Application
import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import app.stillwarm.core.Desk
import app.stillwarm.core.HttpServer
import app.stillwarm.core.Lang
import app.stillwarm.core.SealedFile
import app.stillwarm.core.SealedShelf
import app.stillwarm.core.Sealer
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
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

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
    private fun cipher() = Cipher.getInstance("AES/GCM/NoPadding")
    override fun seal(plain: ByteArray): ByteArray = cipher().run { init(Cipher.ENCRYPT_MODE, key); iv + doFinal(plain) }
    override fun open(sealed: ByteArray): ByteArray = cipher().run { init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, sealed, 0, 12)); doFinal(sealed, 12, sealed.size - 12) }
}

class Home(app: Application) : AndroidViewModel(app) {
    private val files = File(app.noBackupFilesDir, "stillwarm")
    private val sealer = KeystoreSealer()
    private val session = SealedFile(File(files, "session"), sealer)
    private val settings = app.getSharedPreferences("settings", Context.MODE_PRIVATE)
    /** What the person chose before, or Arabic on an Arabic phone, or English. */
    private val lang = settings.getString("lang", null)?.let { runCatching { Lang.valueOf(it) }.getOrNull() } ?: if (Locale.getDefault().language == "ar") Lang.ar else Lang.en
    val desk = Desk(Services(
        server = BuildConfig.SERVER.takeIf { it.isNotEmpty() }?.also { check(URI(it).run { scheme == "https" || (BuildConfig.DEBUG && host in setOf("10.0.2.2", "localhost")) }) { "stillwarm.server needs an https address" } }?.let { HttpServer(it) },
        sample = { country -> (app as StillwarmApp).sample.of(country) },
        saveToken = { t -> runCatching { session.write(t?.encodeToByteArray()) } }, token = { runCatching { session.read()?.decodeToString() }.getOrNull() },
        shelf = { user -> SealedShelf(SealedFile(File(files, "queue-${user.filter { it.isLetterOrDigit() || it == '-' }}"), sealer)) },
        saveLang = { settings.edit().putString("lang", it.name).apply() },
    ), lang)
    init { viewModelScope.launch { desk.start() } }
}

private val readex = FontFamily(Font(R.font.readex_pro_regular), Font(R.font.readex_pro_medium, FontWeight.Medium))

class MainActivity : ComponentActivity() {
    private val home by viewModels<Home>()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) setRecentsScreenshotEnabled(false) // a code or a password must not stay in the list of recent apps
        window.decorView.filterTouchesWhenObscured = true // before Android 12 another app could lie over a button
        val still = Settings.Global.getFloat(contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
        setContent {
            val st by home.desk.state.collectAsStateWithLifecycle()
            // A volunteer may show somebody the code, so only a new password stops screenshots.
            SideEffect { window.setFlags(if (st.secret != null) WindowManager.LayoutParams.FLAG_SECURE else 0, WindowManager.LayoutParams.FLAG_SECURE) }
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
