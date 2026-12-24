#if os(iOS)
import FoodRescueCore
import SwiftUI
import UIKit

public struct RootView: View {
    @State private var model: AppModel
    /// The language the UIKit parts were last made in. See `follow(_:)`.
    @State private var drawnIn: Lang
    @Environment(\.scenePhase) private var scenePhase

    public init(model: AppModel) {
        _model = State(initialValue: model)
        _drawnIn = State(initialValue: model.lang)
        Self.follow(model.lang)
    }

    /// The layout direction of SwiftUI does not reach the parts made by UIKit: text fields, the bar and the back gesture.
    /// They follow the phone unless told otherwise, so in Arabic on an English iPhone they would point the wrong way.
    /// Only views made after this call follow it, so the screens are made again when the language changes.
    static func follow(_ lang: Lang) {
        UIView.appearance().semanticContentAttribute = lang.isRightToLeft ? .forceRightToLeft : .forceLeftToRight
    }

    public var body: some View {
        Group {
            switch model.phase {
            case .starting: ProgressView().controlSize(.large)
            case .signedOut: SignInView(model: model)
            case .choosePassword: NavigationStack { PasswordView(model: model) }
            case .ready: HomeView(model: model)
            }
        }
        .id(drawnIn)
        .onChange(of: model.lang) { _, new in Self.follow(new); drawnIn = new }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.background)
        .tint(Theme.accent)
        .environment(\.layoutDirection, model.lang.isRightToLeft ? .rightToLeft : .leftToRight)
        .environment(\.locale, model.formats.locale)
        .task { await model.start() }
        // Looks for news every ten seconds while the app is in front, as the web app does.
        .task(id: scenePhase) {
            guard scenePhase == .active else { return }
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(10))
                if Task.isCancelled { return }
                // Opened without a signal, the app does not know yet who this is, so it starts again.
                if model.phase == .ready && model.me == nil { await model.start(); continue }
                await model.sync()
                await model.refresh()
            }
        }
    }
}

struct LanguagePicker: View {
    @Bindable var model: AppModel
    var body: some View {
        Picker(model.words("language"), selection: $model.lang) {
            Text(verbatim: "العربية").tag(Lang.ar)
            Text(verbatim: "English").tag(Lang.en)
        }
    }
}

struct SignInView: View {
    let model: AppModel
    @State private var branch = ""
    @State private var login = ""
    @State private var password = ""

    var body: some View {
        let w = model.words
        NavigationStack {
            Form {
                Section { Notice(model: model) }
                    .listRowBackground(Color.clear)
                Section {
                    TextField(w("branch"), text: $branch, prompt: hint(w("branch"))).textContentType(.organizationName).fieldSide(model.lang).accessibilityIdentifier("branch")
                    TextField(w("login"), text: $login, prompt: hint(w("login"))).textContentType(.username).fieldSide(model.lang).accessibilityIdentifier("login")
                    SecureField(w("password"), text: $password, prompt: hint(w("password"))).textContentType(.password).fieldSide(model.lang).accessibilityIdentifier("password")
                } footer: { Text(w("branchHint")).foregroundStyle(Theme.soft) }
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                Section {
                    Button(w("signIn")) { Task { await model.signIn(branch: branch, login: login, password: password); password = "" } }
                        .buttonStyle(MainButton())
                        .accessibilityIdentifier("signIn")
                        .disabled(model.isBusy || branch.isEmpty || login.isEmpty || password.isEmpty)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
                Section { LanguagePicker(model: model) }
            }
            .scrollContentBackground(.hidden)
            .background(Theme.background)
            .navigationTitle(w("name"))
        }
    }
}

struct PasswordView: View {
    let model: AppModel
    @State private var old = ""
    @State private var fresh = ""

    var body: some View {
        let w = model.words
        Form {
            Section { Notice(model: model) }.listRowBackground(Color.clear)
            Section {
                SecureField(w("old"), text: $old, prompt: hint(w("old"))).textContentType(.password).fieldSide(model.lang)
                SecureField(w("fresh"), text: $fresh, prompt: hint(w("fresh"))).textContentType(.newPassword).fieldSide(model.lang)
            } footer: { Text(w("chooseHint")).foregroundStyle(Theme.soft) }
            Section {
                Button(w("choose")) { Task { _ = await model.changePassword(old: old, fresh: fresh) } }
                    .buttonStyle(MainButton())
                    .disabled(model.isBusy || old.isEmpty || fresh.isEmpty)
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            }
        }
        .scrollContentBackground(.hidden)
        .background(Theme.background)
        .navigationTitle(w("changePassword"))
    }
}
#endif
