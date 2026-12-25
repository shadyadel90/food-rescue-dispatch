#if os(iOS)
import CoreText
import FoodRescueCore
import SwiftUI
import UIKit

/// Look 1, the same as the web app: one calm ground, white cards, one green button. No shadow, no gradient and no border on a control or a card.
/// A problem has a warm tint and is never red. Quiet text is one step darker than on the web, because Apple's audit asks for more contrast.
enum Theme {
    static let background = pair(0xF7F6F3, 0x1A1B19), paper = pair(0xFFFFFF, 0x232522), sink = pair(0xEBEAE4, 0x2F322D)
    static let ink = pair(0x353A36, 0xE8E9E4), soft = pair(0x5F625C, 0xB1B5AD), line = pair(0xECEBE6, 0x31342F), edge = pair(0xD6D5CD, 0x474B44)
    static let accent = pair(0x4E6B5C, 0x9DBFAC), action = pair(0x5A7869, 0x56725F), onAction = pair(0xFFFFFF, 0xFFFFFF)
    static let warm = pair(0x7A6440, 0xDCC79C), warmFill = pair(0xF3EDE0, 0x35301F)

    static let corner: CGFloat = 7, small: CGFloat = 5, margin: CGFloat = 24, tall: CGFloat = 52, touch: CGFloat = 44

    static func pairUI(_ light: UInt32, _ dark: UInt32) -> UIColor { UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) } }
    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color { Color(uiColor: pairUI(light, dark)) }
    private static func hex(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 0xFF) / 255, green: CGFloat(v >> 8 & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1) }

    static func color(_ decision: Decision) -> Color { decision == .allow ? accent : warm }
    static func symbol(_ decision: Decision) -> String { decision == .allow ? "checkmark.circle" : decision == .hold ? "pause.circle" : "xmark.circle" }
}

/// Readex Pro, as on the web, in two weights. Every size grows with the reader's own text size.
enum Letters {
    static let regular = "ReadexPro-Regular", medium = "ReadexPro-Medium"
    /// The font files are in this package and not in the app, so they are made known once, before the first screen.
    static let register: Void = {
        for name in [regular, medium] {
            if let url = Bundle.module.url(forResource: name, withExtension: "ttf") { CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil) }
        }
    }()
}
extension Font {
    static let big = Font.custom(Letters.medium, size: 52, relativeTo: .largeTitle)
    static let head = Font.custom(Letters.medium, size: 28, relativeTo: .title)
    static let part = Font.custom(Letters.medium, size: 17, relativeTo: .body)
    static let text = Font.custom(Letters.regular, size: 17, relativeTo: .body)
    static let row = Font.custom(Letters.regular, size: 16, relativeTo: .callout)
    static let rowStrong = Font.custom(Letters.medium, size: 16, relativeTo: .callout)
    static let note = Font.custom(Letters.regular, size: 14, relativeTo: .footnote)
}

/// The one main action of a screen.
struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.rowStrong)
            .multilineTextAlignment(.center)
            .padding(.horizontal, 20).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: Theme.tall)
            // Greyed out but still readable: white on a faded green was too faint to read.
            .foregroundStyle(isEnabled ? Theme.onAction : Theme.ink)
            .background(isEnabled ? Theme.action.opacity(configuration.isPressed ? 0.85 : 1) : Theme.sink, in: .rect(cornerRadius: Theme.corner))
            .contentShape(.rect)
    }
}
/// The second action: words under the button, with no box.
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.row)
            .multilineTextAlignment(.center)
            .foregroundStyle(Theme.soft)
            .frame(maxWidth: .infinity, minHeight: Theme.touch)
            .opacity(configuration.isPressed ? 0.6 : 1)
            .contentShape(.rect)
    }
}
/// Two or more answers beside each other. The chosen one is darker, and VoiceOver says that it is selected.
struct ChoiceButton: ButtonStyle {
    let isChosen: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(isChosen ? .rowStrong : .row)
            .multilineTextAlignment(.center)
            .foregroundStyle(isChosen ? Theme.onAction : Theme.ink)
            .padding(.horizontal, 12).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: Theme.tall, maxHeight: .infinity)
            .background(isChosen ? Theme.action : configuration.isPressed ? Theme.edge : Theme.sink, in: .rect(cornerRadius: Theme.corner))
            .contentShape(.rect)
    }
}

extension View {
    /// An empty UIKit text field takes its side from the keyboard, not from the app, so in Arabic on an English iPhone
    /// its hint sat on the left. Here the side is said in plain terms: the field runs left to right, with its text at the end.
    func fieldSide(_ lang: Lang) -> some View {
        multilineTextAlignment(lang.isRightToLeft ? .trailing : .leading)
            .environment(\.layoutDirection, .leftToRight)
    }
    /// The white box of a field. Every box on a screen has the same height.
    func box() -> some View {
        font(.text).padding(.horizontal, 16).padding(.vertical, 8)
            .frame(maxWidth: .infinity, minHeight: Theme.tall, alignment: .leading)
            .background(Theme.paper, in: .rect(cornerRadius: Theme.corner))
    }
    func title() -> some View { font(.head).foregroundStyle(Theme.ink).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader) }
    /// The bar above a screen that was opened holds the way back and nothing else. The screen says its own title.
    func plainBar(_ title: String) -> some View {
        navigationTitle(title).navigationBarTitleDisplayMode(.inline).toolbarRole(.editor)
            .toolbar { ToolbarItem(placement: .principal) { Color.clear.frame(width: 1, height: 1).accessibilityHidden(true) } }
    }
    /// Lists that Apple draws, in the colours of the rest.
    func calmList() -> some View { font(.row).scrollContentBackground(.hidden).background(Theme.background).foregroundStyle(Theme.ink) }
}
/// The grey hint in an empty field. The system grey is too faint to read on white.
func hint(_ text: String) -> Text { Text(text).foregroundStyle(Theme.soft) }
#endif
