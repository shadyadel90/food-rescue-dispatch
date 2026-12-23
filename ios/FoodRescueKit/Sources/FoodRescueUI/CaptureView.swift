import FoodRescueCore
import SwiftUI

/// The baker's screen. Layout follows the device language, so Arabic runs right to left without extra code.
public struct CaptureView: View {
    @State private var model: CaptureModel
    @FocusState private var isWriting: Bool

    public init(model: CaptureModel) { _model = State(initialValue: model) }

    public var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("What is left, how many, and when was it baked?", text: $model.message, axis: .vertical)
                        .lineLimit(4...10)
                        .focused($isWriting)
                    Button("Save offer") { isWriting = false; Task { await model.save() } }
                        .disabled(!model.canSave)
                } footer: {
                    if model.saveFailed { Text("The offer could not be saved on this phone. Your text is still here.") }
                }
                if !model.queue.isEmpty {
                    Section("Not sent yet") { ForEach(model.queue) { QueueRow(item: $0) } }
                }
            }
            .navigationTitle("New offer")
            .toolbar { Button("Send now", systemImage: "arrow.up.circle") { Task { await model.sync() } }.disabled(model.isSyncing || model.queue.isEmpty) }
            .task { await model.sync() }
        }
    }
}

struct QueueRow: View {
    let item: OutboxItem
    var body: some View {
        LabeledContent {
            Text(item.state == .needsAttention ? "Needs a look" : "Waiting for signal")
        } label: {
            Text(item.createdAt, style: .time)
        }
        .foregroundStyle(item.state == .needsAttention ? .primary : .secondary)
    }
}
