package app.stillwarm.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.scale
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.semantics.toggleableState
import androidx.compose.ui.state.ToggleableState
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/*
 * Look 1, from doc/design_system.md: one calm ground, white cards, one filled button, no shadow and no border on a control.
 * Sizes are those for Android: buttons 56, touch targets 48. Every screen is made of the parts in this file.
 */
data class Palette(val ground: Color, val card: Color, val text: Color, val quiet: Color, val button: Color, val onButton: Color, val soft: Color, val line: Color, val accent: Color, val warn: Color, val warnFill: Color)
val Light = Palette(Color(0xFFF7F6F3), Color.White, Color(0xFF353A36), Color(0xFF6C6F69), Color(0xFF5A7869), Color.White, Color(0xFFEBEAE4), Color(0xFFECEBE6), Color(0xFF4E6B5C), Color(0xFF7A6440), Color(0xFFF3EDE0))
val Dark = Palette(Color(0xFF1A1B19), Color(0xFF232522), Color(0xFFE8E9E4), Color(0xFFA9ADA5), Color(0xFF56725F), Color.White, Color(0xFF2F322D), Color(0xFF31342F), Color(0xFF9DBFAC), Color(0xFFDCC79C), Color(0xFF35301F))

val LocalPalette = staticCompositionLocalOf { Light }
val LocalFont = staticCompositionLocalOf<FontFamily> { FontFamily.Default }
/** The person asked the phone to remove animations. */
val LocalStill = staticCompositionLocalOf { false }
/** One line above every page, for an area where people practise. */
val LocalBanner = staticCompositionLocalOf<String?> { null }
val c: Palette @Composable @ReadOnlyComposable get() = LocalPalette.current

private val Corner = RoundedCornerShape(7.dp)
private val CornerIn = RoundedCornerShape(5.dp)
private const val MOTION = 240
private val Margin = 24.dp

enum class Type(val size: Int, val line: Double, val weight: Int) { Title(28, 1.4, 500), Row(16, 1.5, 400), Body(17, 1.6, 400), Label(16, 1.4, 500), Small(14, 1.6, 400), Number(52, 1.15, 500), Tab(12, 1.4, 400), TabOn(12, 1.4, 500) }
@Composable fun Type.style(color: Color = c.text, align: TextAlign = TextAlign.Unspecified) = TextStyle(color = color, fontFamily = LocalFont.current, fontSize = size.sp, lineHeight = line.em, fontWeight = FontWeight(weight), textAlign = align)

@Composable fun Txt(text: String, modifier: Modifier = Modifier, type: Type = Type.Body, color: Color = c.text, align: TextAlign = TextAlign.Unspecified, lines: Int = Int.MAX_VALUE) = BasicText(text, modifier, type.style(color, align), maxLines = lines)
@Composable fun Title(text: String, align: TextAlign = TextAlign.Center) = Txt(text, Modifier.fillMaxWidth().semantics { heading() }.testTag("title"), Type.Title, align = align)
@Composable fun Quiet(text: String, modifier: Modifier = Modifier.fillMaxWidth(), align: TextAlign = TextAlign.Center) = Txt(text, modifier, Type.Body, c.quiet, align)
@Composable fun Small(text: String, modifier: Modifier = Modifier, align: TextAlign = TextAlign.Unspecified) = Txt(text, modifier, Type.Small, c.quiet, align)
@Composable fun Gap(size: Int) = Spacer(Modifier.size(size.dp))

/** A drawing. The words beside it carry the meaning, so it has none of its own. */
@Composable fun Icon(glyph: Glyph, color: Color = c.text, size: Dp = 24.dp) {
    val paths = remember(glyph) { glyph.path.split('|').map { PathParser().parsePathString(it).toPath() } }
    val flip = glyph.mirrored && LocalLayoutDirection.current == LayoutDirection.Rtl
    Canvas(Modifier.size(size)) { val s = this.size.width / 24f; withTransform({ if (flip) scale(-1f, 1f); scale(s, s, Offset.Zero) }) { for (p in paths) drawPath(p, color, style = Stroke(1.6f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } }
}

/** Pressing dims a control for a moment. There is no other effect, and none that needs a pointer to hover. */
@Composable fun Modifier.press(enabled: Boolean = true, role: Role? = Role.Button, onClick: () -> Unit): Modifier {
    val source = remember { MutableInteractionSource() }; val down by source.collectIsPressedAsState()
    val a by animateFloatAsState(if (down) .72f else 1f, tween(if (LocalStill.current) 0 else 120))
    return this.alpha(a).clickable(source, null, enabled, role = role, onClick = onClick)
}

@Composable fun MainButton(text: String, enabled: Boolean = true, tag: String = "main", onClick: () -> Unit) =
    Box(Modifier.fillMaxWidth().heightIn(min = 56.dp).press(enabled, onClick = onClick).clip(Corner).background(if (enabled) c.button else c.soft).padding(horizontal = 16.dp, vertical = 12.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Label, color = if (enabled) c.onButton else c.quiet, align = TextAlign.Center) }
/** The one quiet line of text under the button. */
@Composable fun QuietButton(text: String, enabled: Boolean = true, tag: String = "quiet", onClick: () -> Unit) =
    Box(Modifier.fillMaxWidth().heightIn(min = 48.dp).press(enabled, onClick = onClick).padding(horizontal = 16.dp, vertical = 8.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Row, color = c.quiet, align = TextAlign.Center) }
@Composable fun RowScope.SoftButton(text: String, tag: String, chosen: Boolean = false, enabled: Boolean = true, onClick: () -> Unit) =
    Box(Modifier.weight(1f).heightIn(min = 56.dp).press(enabled, onClick = onClick).clip(Corner).background(if (chosen) c.button else c.soft).semantics { selected = chosen }.padding(12.dp).testTag(tag), Alignment.Center) { Txt(text, type = Type.Label, color = if (chosen) c.onButton else c.text, align = TextAlign.Center) }
@Composable fun TwoWays(yes: String, no: String, value: Boolean? = null, tag: String = "", enabled: Boolean = true, onAnswer: (Boolean) -> Unit) =
    Row(Modifier.fillMaxWidth(), Arrangement.spacedBy(12.dp)) { SoftButton(yes, "$tag.yes", value == true, enabled) { onAnswer(true) }; SoftButton(no, "$tag.no", value == false, enabled) { onAnswer(false) } }

@Composable fun Card(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) = Column(modifier.fillMaxWidth().clip(Corner).background(c.card).padding(horizontal = 20.dp), content = content)
@Composable fun Rule() = Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
/** Rows with one line between two of them. */
@Composable fun <T> Rows(items: List<T>, row: @Composable (T) -> Unit) = Card { items.forEachIndexed { i, x -> if (i > 0) Rule(); row(x) } }
/** A name and its value. It can open something, and then it shows an arrow. */
@Composable fun Fact(name: String, value: String, missing: Boolean = false, tag: String = "", onClick: (() -> Unit)? = null) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).then(if (onClick != null) Modifier.press(onClick = onClick) else Modifier.semantics(mergeDescendants = true) {}).padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Txt(name, Modifier.weight(1f), Type.Row, c.quiet); Txt(value, Modifier.weight(1.5f), Type.Row, if (missing) c.warn else c.text, TextAlign.End); if (onClick != null) Icon(Glyph.Next, c.quiet, 18.dp)
    }
@Composable fun LinkRow(title: String, more: String? = null, end: String? = null, warn: Boolean = false, tag: String = "", arrow: Boolean = true, onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = if (more == null) 64.dp else 72.dp).press(onClick = onClick).padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) { Txt(title, type = Type.Row); if (more != null) Txt(more, type = Type.Small, color = if (warn) c.warn else c.quiet) }
        if (end != null) Small(end); if (arrow) Icon(Glyph.Next, c.quiet, 18.dp)
    }
/** One of several answers. */
@Composable fun ChoiceRow(text: String, chosen: Boolean, tag: String = "", onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).press(role = Role.RadioButton, onClick = onClick).semantics { selected = chosen }.padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(12.dp), Alignment.CenterVertically) { Txt(text, Modifier.weight(1f), Type.Row); if (chosen) Icon(Glyph.Check, c.accent, 20.dp) }
@Composable fun CheckRow(text: String, on: Boolean, tag: String = "", onClick: () -> Unit) =
    Row(Modifier.fillMaxWidth().heightIn(min = 64.dp).press(role = Role.Checkbox, onClick = onClick).semantics { toggleableState = if (on) ToggleableState.On else ToggleableState.Off }.padding(vertical = 12.dp).testTag(tag), Arrangement.spacedBy(16.dp), Alignment.CenterVertically) {
        Box(Modifier.size(24.dp).clip(CornerIn).background(if (on) c.button else c.soft), Alignment.Center) { if (on) Icon(Glyph.Check, c.onButton, 18.dp) }; Txt(text, Modifier.weight(1f), Type.Row)
    }

@Composable fun Field(value: String, onValue: (String) -> Unit, label: String, hint: String = "", tag: String = "", lines: Int = 1, secret: Boolean = false, latin: Boolean = false, keyboard: KeyboardOptions = KeyboardOptions.Default, onDone: (() -> Unit)? = null) = Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
    if (label.isNotEmpty()) Small(label)
    val style = Type.Body.style().let { if (latin) it.copy(textDirection = androidx.compose.ui.text.style.TextDirection.Ltr) else it }
    BasicTextField(value, onValue, Modifier.fillMaxWidth().semantics { contentDescription = label.ifEmpty { hint } }.testTag(tag), textStyle = style, singleLine = lines == 1, minLines = lines, maxLines = if (lines == 1) 1 else 8, cursorBrush = SolidColor(c.accent),
        keyboardOptions = keyboard, keyboardActions = KeyboardActions(onDone = { onDone?.invoke() }, onGo = { onDone?.invoke() }), visualTransformation = if (secret) PasswordVisualTransformation() else VisualTransformation.None,
        decorationBox = { inner -> Box(Modifier.fillMaxWidth().clip(Corner).background(c.card).heightIn(min = 56.dp).padding(horizontal = 20.dp, vertical = 14.dp), if (lines == 1) Alignment.CenterStart else Alignment.TopStart) { if (value.isEmpty() && hint.isNotEmpty()) Txt(hint, color = c.quiet); inner() } })
}
/** The big number of a screen, with a soft square on each side. It can be typed too, and it starts empty when nobody has answered. */
@Composable fun Stepper(value: String, onStep: (Int) -> Unit, less: String, more: String, onType: ((String) -> Unit)? = null, tag: String = "number", label: String = "", number: Boolean = true) =
    Row(Modifier.fillMaxWidth(), Arrangement.Center, Alignment.CenterVertically) {
        StepButton(Glyph.Minus, less, "$tag.less") { onStep(-1) }
        val style = (if (number) Type.Number else Type.Title).style(align = TextAlign.Center)
        if (onType != null) BasicTextField(value, onType, Modifier.weight(1f).widthIn(min = 96.dp).semantics { contentDescription = label }.testTag(tag), textStyle = style, singleLine = true, cursorBrush = SolidColor(c.accent), keyboardOptions = KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number), decorationBox = { inner -> Box(Modifier.fillMaxWidth(), Alignment.Center) { if (value.isEmpty()) BasicText("–", style = style.copy(color = c.quiet)); inner() } })
        else BasicText(value.ifEmpty { "–" }, Modifier.weight(1f).semantics { contentDescription = if (label.isEmpty()) value else "$label $value"; liveRegion = LiveRegionMode.Polite }.testTag(tag), style)
        StepButton(Glyph.Plus, more, "$tag.more") { onStep(1) }
    }
/** Holding it goes on counting. */
@Composable private fun StepButton(glyph: Glyph, label: String, tag: String, onStep: () -> Unit) {
    val source = remember { MutableInteractionSource() }; val down by source.collectIsPressedAsState(); val step by rememberUpdatedState(onStep); var held by remember { mutableStateOf(false) }
    LaunchedEffect(down) { if (down) { held = false; delay(450); while (true) { held = true; step(); delay(90) } } }
    Box(Modifier.size(52.dp).alpha(if (down) .72f else 1f).clickable(source, null, role = Role.Button) { if (!held) step(); held = false }.clip(Corner).background(c.soft).semantics { contentDescription = label }.testTag(tag), Alignment.Center) { Icon(glyph) }
}

/** What went wrong or what was done. A screen reader says it when it appears. */
@Composable fun Notice(error: String?, note: String?) {
    val text = error ?: note ?: return
    Row(Modifier.fillMaxWidth().clip(Corner).background(if (error != null) c.warnFill else c.soft).padding(horizontal = 16.dp, vertical = 12.dp).semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }.testTag(if (error != null) "error" else "note"), Arrangement.spacedBy(12.dp)) { Box(Modifier.padding(top = 2.dp)) { Icon(if (error != null) Glyph.Warn else Glyph.Check, if (error != null) c.warn else c.accent, 20.dp) }; Txt(text, Modifier.weight(1f), Type.Row, if (error != null) c.warn else c.text) }
}
@Composable fun Badge(glyph: Glyph, warn: Boolean) = Box(Modifier.size(56.dp).clip(Corner).background(if (warn) c.warnFill else c.soft), Alignment.Center) { Icon(glyph, if (warn) c.warn else c.accent) }
@Composable fun Spinner() {
    val line = c.line; val accent = c.accent; val still = LocalStill.current
    val turn = if (still) 0f else rememberInfiniteTransition().animateFloat(0f, 360f, infiniteRepeatable(tween(1100, easing = LinearEasing))).value
    Canvas(Modifier.size(32.dp)) { val s = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round); drawArc(line, 0f, 360f, false, style = s); drawArc(accent, turn - 90, 90f, false, style = s) }
}
@Composable fun Progress(part: Float) { val p by animateFloatAsState(part.coerceIn(0f, 1f), tween(if (LocalStill.current) 0 else MOTION)); Box(Modifier.width(120.dp).height(3.dp).clip(CircleShape).background(c.line)) { Box(Modifier.fillMaxHeight().fillMaxWidth(p).background(c.quiet)) } }

/** The frame of every page: an arrow back, the content, and the actions under the thumb. */
@Composable fun Screen(onBack: (() -> Unit)?, back: String, middle: Boolean = false, progress: Float? = null, bar: (@Composable () -> Unit)? = null, actions: @Composable ColumnScope.() -> Unit = {}, content: @Composable ColumnScope.() -> Unit) =
    Column(Modifier.fillMaxSize().background(c.ground).windowInsetsPadding(WindowInsets.safeDrawing)) {
        val banner = LocalBanner.current
        if (banner != null) Box(Modifier.fillMaxWidth().background(c.warnFill).padding(horizontal = Margin, vertical = 8.dp).testTag("practice"), Alignment.Center) { Txt(banner, type = Type.Small, color = c.warn, align = TextAlign.Center) }
        if (onBack != null || progress != null) Box(Modifier.fillMaxWidth().height(64.dp).padding(horizontal = 12.dp), Alignment.CenterStart) {
            if (onBack != null) Box(Modifier.size(48.dp).press(onClick = onBack).semantics { contentDescription = back }.testTag("back"), Alignment.Center) { Icon(Glyph.Back) }
            if (progress != null) Box(Modifier.align(Alignment.Center)) { Progress(progress) }
        }
        BoxWithConstraints(Modifier.weight(1f).fillMaxWidth(), Alignment.TopCenter) {
            val tall = maxHeight
            Column(Modifier.fillMaxHeight().widthIn(max = 560.dp).fillMaxWidth().verticalScroll(rememberScrollState()).heightIn(min = tall).padding(horizontal = Margin, vertical = 24.dp), if (middle) Arrangement.Center else Arrangement.Top, Alignment.CenterHorizontally, content)
        }
        Column(Modifier.align(Alignment.CenterHorizontally).widthIn(max = 560.dp).fillMaxWidth().padding(start = Margin, end = Margin, top = 12.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp), content = actions)
        bar?.invoke()
    }
data class Tabbed(val glyph: Glyph, val text: String, val tag: String, val on: Boolean, val open: () -> Unit)
@Composable fun BottomBar(tabs: List<Tabbed>) = Column { Rule(); Row(Modifier.fillMaxWidth().padding(vertical = 10.dp)) { for (t in tabs) Column(Modifier.weight(1f).heightIn(min = 48.dp).press(role = Role.Tab, onClick = t.open).semantics { selected = t.on }.testTag(t.tag), Arrangement.spacedBy(4.dp), Alignment.CenterHorizontally) {
    Box(Modifier.size(64.dp, 32.dp).clip(Corner).background(if (t.on) c.soft else Color.Transparent), Alignment.Center) { Icon(t.glyph, if (t.on) c.text else c.quiet) }; Txt(t.text, type = if (t.on) Type.TabOn else Type.Tab, color = if (t.on) c.text else c.quiet)
} } }
/** A question that cannot be undone, over the page and with the safe answer filled. */
@Composable fun Sure(question: String, safe: String, risky: String, onSafe: () -> Unit, onRisky: () -> Unit) = Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = .32f)).clickable(remember { MutableInteractionSource() }, null, onClick = onSafe), Alignment.BottomCenter) {
    Column(Modifier.widthIn(max = 560.dp).fillMaxWidth().clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp)).background(c.ground).clickable(remember { MutableInteractionSource() }, null) {}.windowInsetsPadding(WindowInsets.navigationBars).padding(start = Margin, end = Margin, top = 40.dp, bottom = 12.dp), Arrangement.spacedBy(8.dp)) { Title(question); Gap(16); MainButton(safe, tag = "safe", onClick = onSafe); QuietButton(risky, tag = "risky", onClick = onRisky) }
}

/** A new page fades in and rises by 8. With animations off it is simply there. */
@Composable fun <T> Turn(target: T, key: (T) -> Any?, content: @Composable (T) -> Unit) {
    if (LocalStill.current) { content(target); return }
    val rise = with(androidx.compose.ui.platform.LocalDensity.current) { 8.dp.roundToPx() }
    AnimatedContent(target, contentKey = key, transitionSpec = { (fadeIn(tween(MOTION, easing = FastOutSlowInEasing)) + slideInVertically(tween(MOTION, easing = FastOutSlowInEasing)) { rise }) togetherWith fadeOut(tween(120)) }) { content(it) }
}

/** A crate of mixed food, the same drawing as on the web. */
@Composable fun Crate(width: Dp = 148.dp) {
    val dark = LocalPalette.current == Dark; val leaf = c.accent
    fun p(a: Long, b: Long) = Color(if (dark) b else a)
    val parts = remember(dark) { listOf(
        Triple("M106 26c-1-9 3-14 9-17M108 27c4-6 10-7 15-5M103 27c-4-6-8-8-13-7", null, leaf), Triple("M98 30l14-4 6 34H92Z", p(0xFFD99A62, 0xFFBD8350), null), Triple("M52 20h22l5 12v30H47V32Z", p(0xFFFFFFFF, 0xFFDFE2DC), null), Triple("M47 32h32M58 20v-6h10v6", null, p(0xFFC9CDC6, 0xFF9AA09A)),
        Triple("M12 52c0-14 9-22 19-22s19 8 19 22v12H12Z", p(0xFFD2A679, 0xFFB98D62), null), Triple("M24 38l4 9M34 37l4 9", null, p(0xFFA97C50, 0xFF8C663F)), Triple("M87 40c-9-5-17 1-17 12 0 8 5 14 10 14h14c5 0 10-6 10-14 0-11-8-17-17-12Z", p(0xFF8FA57F, 0xFF7D936E), null), Triple("M87 40c0-5 1-8 4-10", null, leaf),
        Triple("M6 58h120l-6 36H12Z", p(0xFFE3DCCB, 0xFF4A463C), null), Triple("M9 74h114M44 58v36M88 58v36", null, p(0xFFCFC6B1, 0xFF5D584C)),
    ).map { Triple(PathParser().parsePathString(it.first).toPath(), it.second, it.third) } }
    Canvas(Modifier.size(width, width * (100f / 132f))) { val s = size.width / 132f; scale(s, s, pivot = Offset.Zero) { for ((path, fill, line) in parts) { if (fill != null) drawPath(path, fill); if (line != null) drawPath(path, line, style = Stroke(3f, cap = StrokeCap.Round, join = StrokeJoin.Round)) } } }
}
