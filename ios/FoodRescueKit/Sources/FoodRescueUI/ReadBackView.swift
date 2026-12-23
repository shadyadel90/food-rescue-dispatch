import SwiftUI

/// Shows what was understood and asks for a yes. An unknown fact is named as missing and is never filled in.
public struct ReadBackView: View {
    public struct Fact: Identifiable, Sendable {
        public let id: String
        public let label: String
        public let value: String?
        public init(id: String, label: String, value: String?) {
            self.id = id
            self.label = label
            self.value = value
        }
    }
    private let facts: [Fact]
    private let edit: (Fact) -> Void
    private let confirm: () -> Void

    public init(facts: [Fact], edit: @escaping (Fact) -> Void, confirm: @escaping () -> Void) {
        self.facts = facts
        self.edit = edit
        self.confirm = confirm
    }

    private var missing: Int { facts.count { $0.value == nil } }

    public var body: some View {
        List {
            Section("Is this right?") {
                ForEach(facts) { fact in
                    Button { edit(fact) } label: {
                        LabeledContent(fact.label) { Text(fact.value ?? String(localized: "Not said yet")) }
                    }
                    .tint(.primary)
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            Button(action: confirm) { Text(missing == 0 ? "Yes, that is right" : "\(missing) still missing").frame(maxWidth: .infinity) }
                .buttonStyle(.borderedProminent)
                .controlSize(.large)
                .disabled(missing > 0)
                .padding()
        }
    }
}
