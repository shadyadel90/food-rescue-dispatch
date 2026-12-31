#if os(iOS)
import Accessibility
import FoodRescueCore
import SwiftUI

/// One screen: what it is about, and at the bottom what can be done. With very large text the buttons scroll with the rest,
/// because a fixed row of them would leave no room to read.
struct Screen<Content: View, Foot: View>: View {
    var spacing: CGFloat = 24
    @ViewBuilder let content: Content
    @ViewBuilder let foot: Foot
    @Environment(\.dynamicTypeSize) private var size

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: spacing) {
                content
                if size.isAccessibilitySize { actions }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(.horizontal, Theme.margin).padding(.top, 16).padding(.bottom, 24)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(Theme.background)
        .safeAreaInset(edge: .top, spacing: 0) { Theme.background.frame(height: 1).background(Theme.background).accessibilityHidden(true) } // what scrolls away does not show behind the clock
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if !size.isAccessibilitySize && Foot.self != EmptyView.self {
                actions.padding(.horizontal, Theme.margin).padding(.top, 8).padding(.bottom, 8).frame(maxWidth: .infinity).background(Theme.background)
                    .accessibilityElement(children: .contain).accessibilityIdentifier("foot")
            }
        }
        .font(.text).foregroundStyle(Theme.ink)
    }
    private var actions: some View { VStack(spacing: 4) { foot } }
}
extension Screen where Foot == EmptyView {
    init(spacing: CGFloat = 24, @ViewBuilder content: () -> Content) { self.init(spacing: spacing, content: content, foot: { EmptyView() }) }
}

/// White, small corners, one thin line between its rows.
struct Card<Content: View>: View {
    @ViewBuilder let content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: 0) { content }
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Theme.paper, in: .rect(cornerRadius: Theme.corner))
    }
}
struct Rule: View { var body: some View { Theme.line.frame(height: 1).padding(.horizontal, 20).accessibilityHidden(true) } }

/// Two parts beside each other, or one above the other when they need the room. They stay the same two views either way, so
/// nothing is made again when the text grows.
struct Beside: Layout {
    var spacing: CGFloat = 12
    var gap: CGFloat = 2

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard subviews.count == 2 else { return subviews.first?.sizeThatFits(proposal) ?? .zero }
        let plan = measure(proposal.width, subviews)
        return CGSize(width: plan.width, height: plan.height)
    }
    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard subviews.count == 2 else { subviews.first?.place(at: bounds.origin, proposal: proposal); return }
        let plan = measure(bounds.width, subviews), narrow = ProposedViewSize(width: bounds.width, height: nil)
        if plan.isBeside {
            let line = bounds.minY + max(plan.first[.firstTextBaseline], plan.second[.firstTextBaseline])
            subviews[0].place(at: CGPoint(x: bounds.minX, y: line - plan.first[.firstTextBaseline]), proposal: .unspecified)
            subviews[1].place(at: CGPoint(x: bounds.maxX - plan.second.width, y: line - plan.second[.firstTextBaseline]), proposal: .unspecified)
        } else {
            subviews[0].place(at: bounds.origin, proposal: narrow)
            subviews[1].place(at: CGPoint(x: bounds.minX, y: bounds.minY + plan.first.height + gap), proposal: narrow)
        }
    }
    private func measure(_ width: CGFloat?, _ subviews: Subviews) -> (isBeside: Bool, width: CGFloat, height: CGFloat, first: ViewDimensions, second: ViewDimensions) {
        let a = subviews[0].dimensions(in: .unspecified), b = subviews[1].dimensions(in: .unspecified), natural = a.width + spacing + b.width
        let room = width.flatMap { $0.isFinite ? $0 : nil } ?? natural
        if natural <= room {
            let above = max(a[.firstTextBaseline], b[.firstTextBaseline]), below = max(a.height - a[.firstTextBaseline], b.height - b[.firstTextBaseline])
            return (true, room, above + below, a, b)
        }
        let narrow = ProposedViewSize(width: room, height: nil), c = subviews[0].dimensions(in: narrow), d = subviews[1].dimensions(in: narrow)
        return (false, room, c.height + gap + d.height, c, d)
    }
}

/// A name and its value on one row, or one above the other when they need the room.
struct Fact: View {
    let name: String
    let value: String
    @Environment(\.dynamicTypeSize) private var size
    var body: some View {
        Beside { label; Text(value).font(.row).multilineTextAlignment(size.isAccessibilitySize ? .leading : .trailing) }
        .padding(.horizontal, 20).padding(.vertical, 12)
        .frame(maxWidth: .infinity, minHeight: 56, alignment: .leading)
        .accessibilityElement(children: .combine)
    }
    private var label: some View { Text(name).font(.note).foregroundStyle(Theme.soft) }
}
/// Several facts in one card.
struct Facts: View {
    let rows: [(name: String, value: String)]
    var body: some View {
        Card { ForEach(Array(rows.enumerated()), id: \.offset) { i, row in if i > 0 { Rule() }; Fact(name: row.name, value: row.value) } }
    }
}

/// What is needed less often waits behind a line that opens.
struct Fold<Content: View>: View {
    let title: String
    @ViewBuilder let content: Content
    @State private var isOpen = false
    init(_ title: String, @ViewBuilder content: () -> Content) { self.title = title; self.content = content() }
    var body: some View {
        DisclosureGroup(isExpanded: $isOpen) { content } label: { Text(title) }.disclosureGroupStyle(FoldStyle())
    }
}
struct FoldStyle: DisclosureGroupStyle {
    @Environment(\.accessibilityReduceMotion) private var isStill
    func makeBody(configuration: Configuration) -> some View {
        Card {
            Button { withAnimation(isStill ? nil : .easeInOut(duration: 0.24)) { configuration.isExpanded.toggle() } } label: {
                HStack(spacing: 12) {
                    configuration.label.font(.row).multilineTextAlignment(.leading)
                    Spacer(minLength: 0)
                    Image(systemName: "chevron.down").font(.note).foregroundStyle(Theme.soft).rotationEffect(.degrees(configuration.isExpanded ? 180 : 0)).accessibilityHidden(true)
                }
                .padding(.horizontal, 20).padding(.vertical, 8).frame(minHeight: 64).contentShape(.rect)
            }
            .buttonStyle(.plain)
            if configuration.isExpanded { configuration.content.padding(.horizontal, 20).padding(.bottom, 24).frame(maxWidth: .infinity, alignment: .leading) }
        }
    }
}

/// What went wrong or what was done, at the top of a screen. VoiceOver reads it when it appears.
struct Notice: View {
    let model: AppModel
    var body: some View {
        Group {
            if let error = model.error { Warning(text: error) } else if let note = model.note { Label(note, systemImage: "checkmark").font(.note).foregroundStyle(Theme.accent) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .onChange(of: model.error, initial: true) { _, new in if let new { AccessibilityNotification.Announcement(new).post() } }
    }
}
struct Warning: View {
    let text: String
    var symbol = "exclamationmark.triangle"
    var body: some View {
        Label { Text(text).frame(maxWidth: .infinity, alignment: .leading) } icon: { Image(systemName: symbol) }
            .font(.row).foregroundStyle(Theme.warm).padding(16)
            .background(Theme.warmFill, in: .rect(cornerRadius: Theme.corner))
            .accessibilityElement(children: .combine)
    }
}

/// The middle of a screen that says one thing: a drawing or a sign, a title, and one line under it.
struct Middle: View {
    enum Sign { case crate, symbol(String, isProblem: Bool), none }
    let sign: Sign
    let title: String
    var text: String?
    var body: some View {
        VStack(spacing: 12) {
            switch sign {
            case .crate: Image("crate", bundle: .module).accessibilityHidden(true).padding(.bottom, 8)
            case .symbol(let name, let isProblem):
                Image(systemName: name).font(.system(size: 24, weight: .light)).foregroundStyle(isProblem ? Theme.warm : Theme.accent)
                    .frame(width: 56, height: 56).background(isProblem ? Theme.warmFill : Theme.sink, in: .rect(cornerRadius: Theme.corner))
                    .accessibilityHidden(true).padding(.bottom, 8)
            case .none: EmptyView()
            }
            Text(title).title()
            if let text { Text(text).font(.note).foregroundStyle(Theme.soft) }
        }
        .multilineTextAlignment(.center)
        .frame(maxWidth: .infinity)
        .padding(.top, 40).padding(.bottom, 16)
    }
}

/// Answers of equal width. With large text they go one under the other.
struct Choices: View {
    struct Option: Identifiable { let id: String; let text: String }
    let options: [Option]
    let chosen: String?
    let columns: Int
    let pick: (String) -> Void
    @Environment(\.dynamicTypeSize) private var size
    var body: some View {
        let across = size.isAccessibilitySize ? 1 : columns
        Grid(horizontalSpacing: 12, verticalSpacing: 12) {
            ForEach(Array(stride(from: 0, to: options.count, by: across)), id: \.self) { from in
                GridRow {
                    ForEach(options[from..<min(from + across, options.count)]) { option in
                        Button(option.text) { pick(option.id) }
                            .buttonStyle(ChoiceButton(isChosen: chosen == option.id))
                            .accessibilityAddTraits(chosen == option.id ? .isSelected : [])
                            .accessibilityIdentifier("choice.\(option.id)")
                            .gridCellColumns(from + across > options.count && options.count - from == 1 ? across : 1)
                    }
                }
            }
        }
    }
}
/// Yes, no, or not answered yet. Nothing is chosen until a person chooses.
struct YesNo: View {
    let w: Words
    let question: String?
    @Binding var value: Bool?
    let id: String
    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let question { Text(question).font(.part).fixedSize(horizontal: false, vertical: true) }
            Choices(options: [.init(id: "yes", text: w("yes")), .init(id: "no", text: w("no"))], chosen: value.map { $0 ? "yes" : "no" }, columns: 2) { value = $0 == "yes" }
        }
        .accessibilityElement(children: .contain)
        .accessibilityLabel(question ?? "")
        .accessibilityIdentifier(id)
    }
}
/// How many, with a button on each side.
struct Counter: View {
    let w: Words
    let label: String
    let number: String
    @Binding var value: Int
    let most: Int
    let id: String
    /// Words, such as a day and a time, are smaller than a number and may take more than one line.
    var isWords = false
    var body: some View {
        VStack(spacing: 8) {
            HStack(spacing: 24) {
                step("minus", w("less"), -1)
                if isWords {
                    Text(number).font(.head).multilineTextAlignment(.center).fixedSize(horizontal: false, vertical: true).frame(minWidth: 96)
                } else {
                    Text(number).font(.big).monospacedDigit().minimumScaleFactor(0.4).lineLimit(1).frame(minWidth: 96)
                }
                step("plus", w("oneMore"), 1)
            }
            Text(label).font(.note).foregroundStyle(Theme.soft).multilineTextAlignment(.center)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(label).accessibilityValue(number).accessibilityIdentifier(id)
        .accessibilityAdjustableAction { value = min(max(value + ($0 == .increment ? 1 : -1), 0), most) }
    }
    private func step(_ symbol: String, _ name: String, _ by: Int) -> some View {
        Button { value = min(max(value + by, 0), most) } label: {
            Image(systemName: symbol).font(.system(size: 18)).frame(width: Theme.tall, height: Theme.tall).background(Theme.sink, in: .rect(cornerRadius: Theme.corner)).contentShape(.rect)
        }
        .buttonStyle(.plain).buttonRepeatBehavior(.enabled).accessibilityLabel(name)
        .disabled(value + by < 0 || value + by > most)
    }
}
/// A code, one digit to a square. It still reads as one number.
struct Squares: View {
    let digits: [String]
    var isWrong = false
    @ScaledMetric(relativeTo: .title) private var side = 64.0
    var body: some View {
        HStack(spacing: 12) {
            ForEach(0..<4, id: \.self) { i in
                Text(verbatim: digits.indices.contains(i) ? digits[i] : " ").font(.head).monospacedDigit().minimumScaleFactor(0.5)
                    .foregroundStyle(isWrong ? Theme.warm : Theme.ink)
                    .frame(maxWidth: min(side, 76)).frame(height: min(side, 76))
                    .background(isWrong ? Theme.warmFill : Theme.paper, in: .rect(cornerRadius: Theme.corner))
            }
        }
        .environment(\.layoutDirection, .leftToRight)
    }
}
/// A field with its name above it.
struct Named<Content: View>: View {
    let name: String
    @ViewBuilder let content: Content
    init(_ name: String, @ViewBuilder content: () -> Content) { self.name = name; self.content = content() }
    var body: some View { VStack(alignment: .leading, spacing: 8) { Text(name).font(.note).foregroundStyle(Theme.soft).accessibilityHidden(true); content } }
}
/// A choice from a longer list, in a box like any other field.
struct Pick<Content: View>: View {
    let name: String
    let shown: String
    @ViewBuilder let content: Content
    init(_ name: String, shown: String, @ViewBuilder content: () -> Content) { self.name = name; self.shown = shown; self.content = content() }
    var body: some View {
        Menu { content } label: {
            HStack(spacing: 8) {
                Text(shown).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                Image(systemName: "chevron.down").font(.note).foregroundStyle(Theme.soft)
            }
            .foregroundStyle(Theme.ink).box().contentShape(.rect)
        }
        .accessibilityLabel(name).accessibilityValue(shown)
    }
}
/// A row that opens another screen.
struct Go<Value: Hashable>: View {
    let text: String
    let value: Value
    var end: String?
    var body: some View {
        NavigationLink(value: value) {
            HStack(spacing: 12) {
                Text(text).font(.row).multilineTextAlignment(.leading)
                Spacer(minLength: 0)
                if let end { Text(end).font(.note).foregroundStyle(Theme.accent) }
                Chevron()
            }
                .padding(.horizontal, 20).padding(.vertical, 8).frame(minHeight: 64).contentShape(.rect)
        }
        .buttonStyle(.plain)
    }
}
struct Chevron: View { var body: some View { Image(systemName: "chevron.forward").font(.note).foregroundStyle(Theme.soft).accessibilityHidden(true) } }
#endif
