#if os(iOS)
import FoodRescueCore
import SwiftUI
import UIKit

/// The colours of the web app. One accent, and three colours that only a rule result may use.
enum Theme {
    static let background = pair(0xEEEFEE, 0x15191A), paper = pair(0xFFFFFF, 0x1E2425), sink = pair(0xE4E6E5, 0x262D2E)
    static let ink = pair(0x1D2426, 0xE7EBEA), soft = pair(0x566063, 0xA3ADAE), line = pair(0xCFD4D3, 0x394243)
    static let accent = pair(0x17596B, 0x86C5D4), onAccent = pair(0xFFFFFF, 0x0F2329)
    static let allow = pair(0x2B6638, 0x93CDA1), hold = pair(0x7D5200, 0xE3B663), block = pair(0x9D2429, 0xF39B98)

    private static func pair(_ light: UInt32, _ dark: UInt32) -> Color { Color(uiColor: UIColor { $0.userInterfaceStyle == .dark ? hex(dark) : hex(light) }) }
    private static func hex(_ v: UInt32) -> UIColor { UIColor(red: CGFloat(v >> 16 & 0xFF) / 255, green: CGFloat(v >> 8 & 0xFF) / 255, blue: CGFloat(v & 0xFF) / 255, alpha: 1) }

    static func color(_ decision: Decision) -> Color { decision == .allow ? allow : decision == .hold ? hold : block }
    static func symbol(_ decision: Decision) -> String { decision == .allow ? "checkmark.circle" : decision == .hold ? "pause.circle" : "xmark.circle" }
}

struct MainButton: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.body.weight(.semibold))
            .frame(maxWidth: .infinity, minHeight: 50)
            // Greyed out but still readable: white on a faded accent was too faint to read.
            .foregroundStyle(isEnabled ? Theme.onAccent : Theme.soft)
            .background(isEnabled ? Theme.accent.opacity(configuration.isPressed ? 0.8 : 1) : Theme.sink, in: .rect(cornerRadius: 10))
    }
}
struct QuietButton: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .frame(maxWidth: .infinity, minHeight: 48)
            .foregroundStyle(Theme.accent)
            .background(configuration.isPressed ? Theme.sink : .clear, in: .rect(cornerRadius: 10))
            .overlay(RoundedRectangle(cornerRadius: 10).strokeBorder(Theme.line))
    }
}

extension View {
    /// An empty UIKit text field takes its side from the keyboard, not from the app, so in Arabic on an English iPhone
    /// its hint sat on the left. Here the side is said in plain terms: the field runs left to right, with its text at the end.
    func fieldSide(_ lang: Lang) -> some View {
        multilineTextAlignment(lang.isRightToLeft ? .trailing : .leading)
            .environment(\.layoutDirection, .leftToRight)
    }
    /// A section title that grows with the reader's text size.
    func sectionTitle() -> some View { font(.subheadline.weight(.semibold)).foregroundStyle(Theme.soft) }
}
/// The grey hint in an empty field. The system grey is too faint to read on white.
func hint(_ text: String) -> Text { Text(text).foregroundStyle(Theme.soft) }

/// What went wrong or what was done, at the top of a screen. VoiceOver reads it when it appears.
struct Notice: View {
    let model: AppModel
    var body: some View {
        Group {
            if let error = model.error { row(error, "exclamationmark.triangle", Theme.block) } else if let note = model.note { row(note, "checkmark", Theme.allow) }
        }
        .onChange(of: model.error, initial: true) { _, new in if let new { AccessibilityNotification.Announcement(new).post() } }
    }
    private func row(_ text: String, _ symbol: String, _ color: Color) -> some View {
        Label(text, systemImage: symbol).font(.callout).foregroundStyle(color).frame(maxWidth: .infinity, alignment: .leading)
    }
}
struct Fact: View {
    let name: String
    let value: String
    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(name).font(.footnote.weight(.semibold)).foregroundStyle(Theme.soft)
            Text(value)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
}
#endif
