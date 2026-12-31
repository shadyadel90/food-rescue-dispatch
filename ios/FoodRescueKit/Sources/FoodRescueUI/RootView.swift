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
        Letters.register
        Self.follow(model.lang)
        Self.paintBars()
    }

    /// The layout direction of SwiftUI does not reach the parts made by UIKit: text fields, the bar and the back gesture.
    /// They follow the phone unless told otherwise, so in Arabic on an English iPhone they would point the wrong way.
    /// Only views made after this call follow it, so the screens are made again when the language changes.
    static func follow(_ lang: Lang) {
        UIView.appearance().semanticContentAttribute = lang.isRightToLeft ? .forceRightToLeft : .forceLeftToRight
    }

    /// The two bars are Apple's own, in the colours and letters of the rest: flat, with one thin line.
    private static func paintBars() {
        let ink = Theme.pairUI(0x353A36, 0xE8E9E4), soft = Theme.pairUI(0x5F625C, 0xB1B5AD), ground = Theme.pairUI(0xF7F6F3, 0x1A1B19)
        let top = UINavigationBarAppearance()
        top.configureWithOpaqueBackground()
        top.backgroundColor = ground
        top.shadowColor = .clear
        for name in [Letters.medium] { if let font = UIFont(name: name, size: 17) { top.titleTextAttributes = [.font: font, .foregroundColor: ink] } }
        UINavigationBar.appearance().standardAppearance = top
        UINavigationBar.appearance().scrollEdgeAppearance = top
        UINavigationBar.appearance().compactAppearance = top
        let bottom = UITabBarAppearance()
        bottom.configureWithOpaqueBackground()
        bottom.backgroundColor = ground
        bottom.shadowColor = Theme.pairUI(0xECEBE6, 0x31342F)
        for item in [bottom.stackedLayoutAppearance, bottom.inlineLayoutAppearance, bottom.compactInlineLayoutAppearance] {
            item.normal.iconColor = soft
            item.selected.iconColor = ink
            if let font = UIFont(name: Letters.regular, size: 12) { item.normal.titleTextAttributes = [.font: font, .foregroundColor: soft] }
            if let font = UIFont(name: Letters.medium, size: 12) { item.selected.titleTextAttributes = [.font: font, .foregroundColor: ink] }
        }
        UITabBar.appearance().standardAppearance = bottom
        UITabBar.appearance().scrollEdgeAppearance = bottom
    }

    @ViewBuilder private var pages: some View {
        switch model.phase {
        case .starting: ProgressView().controlSize(.large)
        case .signedOut: SignInView(model: model)
        case .choosePassword: NavigationStack { PasswordView(model: model) }
        case .ready: HomeView(model: model)
        }
    }
    public var body: some View {
        Group {
            if model.phase != .signedOut, model.me?.practice != nil {
                VStack(spacing: 0) { PracticeLine(text: model.words("practice.here")); pages }
            } else { pages }
        }
        .id(drawnIn)
        .onChange(of: model.lang) { _, new in Self.follow(new); drawnIn = new }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Theme.background)
        .tint(Theme.accent)
        .font(.text)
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

/// iOS offers to save a password after a sign-in, and nothing but a plain field stops it. A test asks for the plain field, because on
/// a slow Mac that sheet comes at any moment and covers the screen that is being looked at. An app from the store always hides what is typed.
struct SecretField: View {
    let name: String
    @Binding var text: String
    var prompt: Text
    var type = UITextContentType.password

    private var isHidden: Bool {
        #if DEBUG
        return !UserDefaults.standard.bool(forKey: "noPasswordSheet")
        #else
        return true
        #endif
    }
    var body: some View {
        if isHidden { SecureField(name, text: $text, prompt: prompt).textContentType(type) } else { TextField(name, text: $text, prompt: prompt).textInputAutocapitalization(.never).autocorrectionDisabled() }
    }
}

/// One line above every page of an area where people practise. It stops growing before it would take the whole screen.
struct PracticeLine: View {
    let text: String
    var body: some View {
        Text(text).font(.note).foregroundStyle(Theme.warm).multilineTextAlignment(.center)
            .dynamicTypeSize(...DynamicTypeSize.accessibility1)
            .padding(.horizontal, Theme.margin).padding(.vertical, 8)
            .frame(maxWidth: .infinity)
            .background(Theme.warmFill)
            .accessibilityIdentifier("practice")
    }
}

struct SignInView: View {
    let model: AppModel
    @State private var branch = ""
    @State private var login = ""
    @State private var password = ""
    @FocusState private var typing: Field?
    private enum Field { case branch, login, password }

    var body: some View {
        let w = model.words
        Screen {
            Middle(sign: .crate, title: w("name"))
            Notice(model: model)
            Named(w("branch")) {
                TextField(w("branch"), text: $branch, prompt: hint(w("branch"))).textContentType(.organizationName).fieldSide(model.lang).accessibilityIdentifier("branch").focused($typing, equals: .branch).submitLabel(.next).onSubmit { typing = .login }.box()
                Text(w("branchHint")).font(.note).foregroundStyle(Theme.soft)
            }
            Named(w("login")) { TextField(w("login"), text: $login, prompt: hint(w("login"))).textContentType(.username).fieldSide(model.lang).accessibilityIdentifier("login").focused($typing, equals: .login).submitLabel(.next).onSubmit { typing = .password }.box() }
            Named(w("password")) { SecretField(name: w("password"), text: $password, prompt: hint(w("password"))).fieldSide(model.lang).accessibilityIdentifier("password").focused($typing, equals: .password).submitLabel(.go).onSubmit { signIn() }.box() }
            Languages(model: model)
        } foot: {
            Button(w("signIn")) { signIn() }
                .buttonStyle(MainButton())
                .accessibilityIdentifier("signIn")
                .disabled(!isReady)
        }
        .textInputAutocapitalization(.never)
        .autocorrectionDisabled()
    }
    private var isReady: Bool { !(model.isBusy || branch.isEmpty || login.isEmpty || password.isEmpty) }
    private func signIn() {
        guard isReady else { return }
        typing = nil
        Task { await model.signIn(branch: branch, login: login, password: password); password = "" }
    }
}

struct Languages: View {
    let model: AppModel
    var body: some View {
        Choices(options: [.init(id: "ar", text: "العربية"), .init(id: "en", text: "English")], chosen: model.lang.rawValue, columns: 2) { if let lang = Lang(rawValue: $0) { model.lang = lang } }
            .accessibilityElement(children: .contain).accessibilityLabel(model.words("language"))
    }
}

struct PasswordView: View {
    let model: AppModel
    @State private var old = ""
    @State private var fresh = ""

    var body: some View {
        let w = model.words
        Screen {
            Text(w("choose")).title()
            Notice(model: model)
            Named(w("old")) { SecureField(w("old"), text: $old, prompt: hint(w("old"))).textContentType(.password).fieldSide(model.lang).box() }
            Named(w("fresh")) {
                SecureField(w("fresh"), text: $fresh, prompt: hint(w("fresh"))).textContentType(.newPassword).fieldSide(model.lang).box()
                Text(w("chooseHint")).font(.note).foregroundStyle(Theme.soft)
            }
        } foot: {
            Button(w("choose")) { Task { _ = await model.changePassword(old: old, fresh: fresh) } }
                .buttonStyle(MainButton())
                .disabled(model.isBusy || old.isEmpty || fresh.isEmpty)
        }
        .plainBar(w("changePassword"))
    }
}
#endif
