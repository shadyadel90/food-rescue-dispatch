#if os(iOS)
import FoodRescueCore
import SwiftUI

/// What an admin needs away from a desk: let someone in, make a new password, shut an account.
/// Roles, branches and the list of changes are managed in the web app.
struct PeopleView: View {
    let model: AppModel
    @State private var isAdding = false
    @State private var chosen: Account?

    var body: some View {
        let w = model.words, f = model.formats
        List {
            if model.error != nil { Section { Notice(model: model) } }
            ForEach(model.people) { person in
                Button { model.secret = nil; model.error = nil; chosen = person } label: {
                    VStack(alignment: .leading, spacing: 2) {
                        Text(person.name + (person.you ? " (\(w("admin.you")))" : "")).foregroundStyle(person.closed ? Theme.soft : Theme.ink)
                        Text([w("who.\(person.role.rawValue)"), branch(person.branch, w), person.closed ? w("admin.closed") : person.mustChange ? w("admin.waiting") : nil].compactMap { $0 }.joined(separator: f.separator))
                            .font(.subheadline).foregroundStyle(Theme.soft)
                    }
                }
                .disabled(person.you)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .navigationTitle(w("admin.title.people"))
        .toolbar { Button(w("admin.addPerson"), systemImage: "plus") { model.secret = nil; model.error = nil; isAdding = true } }
        .task { await model.loadPeople() }
        .sheet(isPresented: $isAdding) { AddPersonView(model: model) }
        .sheet(item: $chosen) { PersonView(model: model, person: $0) }
    }
    private func branch(_ path: String, _ w: Words) -> String { model.branches.first { $0.path == path }?.code ?? w("admin.area") }
}

struct SecretView: View {
    let model: AppModel
    var body: some View {
        if let secret = model.secret {
            Section {
                Text(secret.password).font(.title2.weight(.semibold)).monospaced().textSelection(.enabled).environment(\.layoutDirection, .leftToRight)
            } header: { Text(model.words("admin.secret", secret.login)).foregroundStyle(Theme.soft) } footer: { Text(model.words("admin.secretHint")).foregroundStyle(Theme.soft) }
        }
    }
}

struct AddPersonView: View {
    let model: AppModel
    @Environment(\.dismiss) private var dismiss
    @State private var name = ""
    @State private var login = ""
    @State private var role = Role.volunteer
    @State private var branch = ""

    var body: some View {
        let w = model.words
        NavigationStack {
            Form {
                if model.error != nil { Section { Notice(model: model) } }
                SecretView(model: model)
                if model.secret == nil {
                    Section {
                        TextField(w("admin.name"), text: $name, prompt: hint(w("admin.name"))).fieldSide(model.lang)
                        TextField(w("admin.login"), text: $login, prompt: hint(w("admin.login"))).textInputAutocapitalization(.never).autocorrectionDisabled().fieldSide(model.lang)
                        Picker(w("admin.role"), selection: $role) { ForEach(Role.allCases, id: \.self) { Text(w("who.\($0.rawValue)")).tag($0) } }
                        Picker(w("admin.branch"), selection: $branch) {
                            ForEach(model.branches) { Text($0.code ?? $0.path).tag($0.path) }
                            if role == .admin, let area = model.me?.branch { Text(w("admin.area")).tag(area) }
                        }
                    } footer: { Text(w("admin.loginHint")).foregroundStyle(Theme.soft) }
                    Button(w("admin.addPerson")) { Task { _ = await model.addPerson(name: name, login: login, role: role, branch: branch) } }
                        .disabled(model.isBusy || name.isEmpty || login.isEmpty || branch.isEmpty)
                }
            }
            .navigationTitle(w("admin.addPerson"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(w("done")) { model.secret = nil; dismiss() } }
            .onAppear { branch = model.branches.first?.path ?? "" }
        }
    }
}

struct PersonView: View {
    let model: AppModel
    let person: Account
    @Environment(\.dismiss) private var dismiss
    @State private var isAsking = false

    private var current: Account { model.people.first { $0.id == person.id } ?? person }
    var body: some View {
        let w = model.words
        NavigationStack {
            Form {
                if model.error != nil { Section { Notice(model: model) } }
                SecretView(model: model)
                Section {
                    LabeledContent(w("admin.login"), value: current.login ?? "")
                    LabeledContent(w("admin.role"), value: w("who.\(current.role.rawValue)"))
                }
                Section {
                    Button(w("admin.newPassword")) { Task { await model.newPassword(for: current) } }
                    if current.closed {
                        Button(w("admin.open")) { Task { await model.setClosed(false, current) } }
                    } else {
                        Button(w("admin.close"), role: .destructive) { isAsking = true }
                            .confirmationDialog(w("admin.closeSure"), isPresented: $isAsking, titleVisibility: .visible) {
                                Button(w("admin.close"), role: .destructive) { Task { await model.setClosed(true, current) } }
                                Button(w("admin.keep"), role: .cancel) {}
                            }
                    }
                }
                .disabled(model.isBusy)
            }
            .navigationTitle(current.name)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button(w("done")) { model.secret = nil; dismiss() } }
        }
    }
}
#endif
