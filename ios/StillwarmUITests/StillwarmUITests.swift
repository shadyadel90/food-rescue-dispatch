import XCTest

/// Walks one offer through all five roles against the local API, in English and in Arabic, and looks at what
/// "Look at these first on a phone" in ios/README.md asks for, as far as a UI test can.
///
/// Start the API with `npm run app`, then pass the password it printed and the process id of `node apps/api/src/main.ts`:
///
///     TEST_RUNNER_STILLWARM_PASSWORD=... TEST_RUNNER_STILLWARM_API_PID=... TEST_RUNNER_STILLWARM_SERVER=http://localhost:8787 xcodebuild test -project ios/Stillwarm.xcodeproj -scheme Stillwarm -destination ...
///
/// The pictures go to docs/design/screenshots/iphone. All the data is the invented sample data of the API.
@MainActor
final class StillwarmUITests: XCTestCase {
    struct City {
        let lang: String, branch: String, cc: String, message: String, yes: String, no: String, signOut: String, others: String
        var rtl: Bool { lang == "ar" }
    }
    static let english = City(lang: "en", branch: "london", cc: "gb", message: "30 plain loaves, baked at 6 this morning, wrapped",
                              yes: "Yes", no: "No", signOut: "Sign out", others: "With others now")
    static let arabic = City(lang: "ar", branch: "alexandria", cc: "eg", message: "عندي حوالي أربعين رغيف فينو سادة، طالعين من الفرن النهارده الساعة ستة الصبح ومتغلفين",
                             yes: "نعم", no: "لا", signOut: "خروج", others: "عند غيرك الآن")
    static let largest = ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXXXL"]
    static let shots = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
        .appendingPathComponent("docs/design/screenshots/iphone")

    var password: String { ProcessInfo.processInfo.environment["STILLWARM_PASSWORD"] ?? "" }

    // MARK: One offer, five roles

    func testArabicWalk() throws { try walk(Self.arabic) }
    func testEnglishWalk() throws { try walk(Self.english) }

    private func walk(_ c: City) throws {
        continueAfterFailure = false
        XCTAssertFalse(password.isEmpty, "Set TEST_RUNNER_STILLWARM_PASSWORD to the password that npm run app printed")
        let p = c.lang

        var app = launch(c)
        signOutIfNeeded(app, c)
        shot("\(p)-01-sign-in")
        signIn(app, c, "donor")
        shot("\(p)-02-donor-home")
        let field = el(app, "message")
        reveal(app, field)
        type(field, c.message)
        tap(app, "send")
        let id = try openedOffer(app)
        shot("\(p)-03-donor-facts")
        answerSafetyQuestions(app, c)
        tap(app, "confirm")
        waitStatus(app, id, "IN_REVIEW")
        shot("\(p)-04-donor-in-review")

        app = switchTo(c, "dispatcher")
        open(app, id)
        shot("\(p)-05-dispatcher-approve")
        tap(app, "approve")
        waitStatus(app, id, "OFFERED")

        app = switchTo(c, "charity")
        open(app, id)
        shot("\(p)-06-charity-answer")
        tap(app, "accept")
        waitStatus(app, id, "ACCEPTED")

        app = switchTo(c, "volunteer2")
        open(app, id)
        shot("\(p)-07-volunteer-take")
        tap(app, "claim")
        waitStatus(app, id, "CLAIMED")

        app = switchTo(c, "donor")
        open(app, id)
        let shown = el(app, "handoverCode")
        reveal(app, shown)
        wait(for: shown, "label MATCHES '^[0-9] [0-9] [0-9] [0-9]$'", "The donor never saw a four digit code")
        let code = shown.label.replacingOccurrences(of: " ", with: "")
        shot("\(p)-08-donor-code")

        app = switchTo(c, "volunteer2")
        open(app, id)
        let box = el(app, "code")
        reveal(app, box)
        type(box, code)
        choose(app, "torn", c.no)
        choose(app, "doorSpoil", c.no)
        shot("\(p)-09-volunteer-handover")
        tap(app, "handover")
        waitStatus(app, id, "PICKED_UP")

        app = switchTo(c, "charity")
        open(app, id)
        shot("\(p)-10-charity-receive")
        tap(app, "received")
        waitStatus(app, id, "RECEIVED")
        shot("\(p)-11-charity-received")

        app = switchTo(c, "admin")
        tap(app, "closed")
        open(app, id)
        shot("\(p)-12-admin-received")

        // README check 1: the bar and the back gesture follow the language of the app, not of the phone, which is English.
        let back = app.navigationBars.buttons.element(boundBy: 0)
        XCTAssertTrue(back.waitForExistence(timeout: 5), "No back button on the offer")
        if c.rtl {
            XCTAssertGreaterThan(back.frame.midX, app.frame.midX, "In Arabic the back button belongs on the right")
        } else {
            XCTAssertLessThan(back.frame.midX, app.frame.midX, "In English the back button belongs on the left")
        }
        let from = app.coordinate(withNormalizedOffset: CGVector(dx: c.rtl ? 0.995 : 0.005, dy: 0.5))
        from.press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: c.rtl ? 0.2 : 0.8, dy: 0.5)))
        XCTAssertTrue(el(app, "offer.\(id)").waitForExistence(timeout: 5), "Swiping in from the \(c.rtl ? "right" : "left") edge did not go back")
        shot("\(p)-13-admin-after-back-swipe")
    }

    /// Answers the safety list the way an honest baker would, as the web app's end-to-end test does.
    private func answerSafetyQuestions(_ app: XCUIApplication, _ c: City) {
        let allergens = el(app, "allergens"), wheat = el(app, "allergen.gluten_wheat")
        reveal(app, allergens)
        if !wheat.exists { allergens.tap() }
        reveal(app, wheat)
        turnOn(wheat, c)
        for (question, yes) in [("packaged", true), ("needsChilling", false), ("packagingDamaged", false), ("leftUnattended", false),
                                ("servedBefore", false), ("homeMade", false), ("spoilage", false)] {
            choose(app, "ask.\(question)", yes ? c.yes : c.no)
        }
    }

    // MARK: README check 2: the largest text, and what VoiceOver reads

    func testLargestText() throws {
        continueAfterFailure = false
        for c in [Self.english, Self.arabic] {
            let app = launch(c, extra: Self.largest)
            signOutIfNeeded(app, c)
            shot("\(c.lang)-20-largest-sign-in")
            signIn(app, c, "donor")
            shot("\(c.lang)-21-largest-donor-home")
            let row = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer.'")).firstMatch
            reveal(app, row)
            row.tap()
            XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer|' AND NOT identifier ENDSWITH '|'")).firstMatch.waitForExistence(timeout: 30))
            shot("\(c.lang)-22-largest-offer")
            scroll(app, up: true)
            shot("\(c.lang)-23-largest-offer-lower")
        }
    }

    /// No test can listen to VoiceOver. Xcode's audit checks what it reads: labels, sizes of what can be tapped, contrast and text that is cut off.
    func testAccessibilityAudit() throws {
        continueAfterFailure = true
        for c in [Self.english, Self.arabic] {
            let app = launch(c)
            signOutIfNeeded(app, c)
            audit(app, "\(c.lang) sign in")
            signIn(app, c, "donor")
            audit(app, "\(c.lang) donor home")
            // The audit flagged the title of the second list low on the screen. The same title is checked again in the middle of it.
            let title = app.staticTexts[c.others]
            for _ in 0..<4 where title.exists && title.frame.midY > app.frame.height / 2 {
                app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)))
            }
            audit(app, "\(c.lang) donor home, title in the middle")
            let row = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer.'")).firstMatch
            reveal(app, row)
            row.tap()
            XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer|' AND NOT identifier ENDSWITH '|'")).firstMatch.waitForExistence(timeout: 30))
            audit(app, "\(c.lang) offer")
        }
    }

    private func audit(_ app: XCUIApplication, _ place: String) {
        settle() // a screen still sliding or fading in reads as faint text that is not on the screen
        do {
            try app.performAccessibilityAudit { issue in
                XCTFail("\(place): \(issue.compactDescription). \(issue.detailedDescription) (\(issue.element?.debugDescription.prefix(160) ?? "no element"))")
                return true // recorded above, with the place it was found
            }
        } catch { XCTFail("\(place): the audit did not run: \(error)") }
    }

    // MARK: Dark mode, and what VoiceOver would read

    /// On the iPhone 17 Pro simulator with iOS 26.1 neither this nor `simctl ui appearance dark` turned the screens dark,
    /// so its pictures showed light mode and were not kept. The VoiceOver checks here passed.
    func testDarkMode() throws {
        continueAfterFailure = true
        XCUIDevice.shared.appearance = .dark
        addTeardownBlock { @MainActor in XCUIDevice.shared.appearance = .light }
        for c in [Self.english, Self.arabic] {
            let app = launch(c)
            signOutIfNeeded(app, c)
            settle()
            shot("\(c.lang)-40-dark-sign-in")
            audit(app, "\(c.lang) dark sign in")
            signIn(app, c, "donor")
            settle()
            shot("\(c.lang)-41-dark-donor-home")
            audit(app, "\(c.lang) dark donor home")
            // VoiceOver reads names, not pictures: the menu says what it is, and an offer is read as one line.
            XCTAssertEqual(el(app, "settings").label, c.rtl ? "الإعدادات" : "Settings")
            let row = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer.'")).firstMatch
            reveal(app, row)
            XCTAssertFalse(row.label.isEmpty, "An offer on the list has nothing for VoiceOver to read")
            row.tap()
            XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer|' AND NOT identifier ENDSWITH '|'")).firstMatch.waitForExistence(timeout: 30))
            settle()
            shot("\(c.lang)-42-dark-offer")
            audit(app, "\(c.lang) dark offer")
        }
    }

    // MARK: README check 3: an offer written without a signal, then the app closed and opened again

    func testOfflineQueue() throws {
        continueAfterFailure = false
        guard let pid = Int32(ProcessInfo.processInfo.environment["STILLWARM_API_PID"] ?? "") else {
            XCTFail("Set TEST_RUNNER_STILLWARM_API_PID to the process id of node apps/api/src/main.ts"); return
        }
        let c = Self.english
        var app = launch(c)
        signOutIfNeeded(app, c)
        signIn(app, c, "donor")
        let token = serverToken(c, "donor")
        let before = openOffers(token)
        // Pausing the API, rather than stopping it, keeps its database. Its answers then never come, as on a train in a tunnel.
        XCTAssertEqual(kill(pid, SIGSTOP), 0, "Could not pause the API: errno \(errno)")
        addTeardownBlock { _ = kill(pid, SIGCONT) }
        let field = el(app, "message")
        reveal(app, field)
        type(field, "12 plain rolls, baked at 6 this morning, wrapped")
        tap(app, "send")
        XCTAssertTrue(el(app, "queued").waitForExistence(timeout: 60), "The offer was not kept on the phone")
        shot("en-30-offline-kept")

        app.terminate()
        app = launch(c)
        XCTAssertTrue(el(app, "retry").waitForExistence(timeout: 60), "Without the server the app should say it could not load")
        shot("en-31-offline-reopened")

        XCTAssertEqual(kill(pid, SIGCONT), 0, "Could not resume the API: errno \(errno)")
        let back = Date()
        func mark(_ step: String) { print("Offline check: \(step) \(Int(Date().timeIntervalSince(back))) s after the signal came back") }
        // The app tries again by itself every ten seconds. Tapping "Try again" here raced it: the list came back
        // under the finger within 3 seconds, and the tap opened an offer, a screen without the menu.
        let retry = el(app, "retry")
        wait(for: retry, "exists == false", "The app still says it could not load")
        mark("the list replaced the message")
        loaded(app, "The list did not load after the signal came back")
        mark("the list was loaded")
        wait(for: el(app, "queued"), "exists == false", "The kept offer was never sent")
        mark("the queue was empty")
        let sent = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer.' AND label CONTAINS '12'")).firstMatch
        XCTAssertTrue(sent.waitForExistence(timeout: 30), "The kept offer is not on the list")
        shot("en-32-offline-sent")
        // The phone may have sent it twice: once before the app was closed, and again from the queue. The server keeps one.
        Thread.sleep(forTimeInterval: 12) // one more round of the app's ten-second loop
        let after = openOffers(token)
        XCTAssertEqual(after.count - before.count, 1, "The server should hold the kept offer once")
        let new = after.filter { id in !before.contains(id) }
        print("Offline check: new offers on the server \(new)")
    }

    // MARK: The server, asked directly

    private var server: String { ProcessInfo.processInfo.environment["STILLWARM_SERVER"] ?? "http://localhost:8787" }
    private final class Box: @unchecked Sendable { var json: [String: Any] = [:] }
    private func ask(_ method: String, _ path: String, token: String? = nil, body: [String: String]? = nil) -> [String: Any] {
        var request = URLRequest(url: URL(string: "\(server)/\(path)")!, timeoutInterval: 20)
        request.httpMethod = method
        if let token { request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization") }
        if let body {
            request.httpBody = try? JSONSerialization.data(withJSONObject: body)
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        let box = Box(), done = DispatchSemaphore(value: 0)
        URLSession.shared.dataTask(with: request) { data, _, _ in
            box.json = (data.flatMap { try? JSONSerialization.jsonObject(with: $0) } as? [String: Any]) ?? [:]
            done.signal()
        }.resume()
        _ = done.wait(timeout: .now() + 25)
        return box.json
    }
    private func serverToken(_ c: City, _ role: String) -> String {
        let token = ask("POST", "v1/sessions", body: ["branch": c.branch, "login": "\(role)-\(c.cc)", "password": password])["token"] as? String
        XCTAssertNotNil(token, "Could not sign in to \(server) from the test")
        return token ?? ""
    }
    /// The ids, with the server's time each was written: the API's clock starts at 14:00 UTC when it starts.
    private func openOffers(_ token: String) -> [String] {
        let offers = ask("GET", "v1/offers?state=open", token: token)["offers"] as? [[String: Any]] ?? []
        return offers.map { "\($0["id"] ?? "") \($0["capturedAt"] ?? "")" }
    }

    // MARK: Helpers

    private func launch(_ c: City, extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-lang", c.lang] + extra
        app.launch()
        return app
    }
    private func signOutIfNeeded(_ app: XCUIApplication, _ c: City) {
        let branch = app.textFields["branch"]
        if branch.waitForExistence(timeout: 8) { return }
        let settings = el(app, "settings")
        XCTAssertTrue(settings.waitForExistence(timeout: 40), "Neither the sign-in form nor the menu appeared")
        settings.tap()
        let item = app.buttons["signOut"]
        (item.waitForExistence(timeout: 3) ? item : app.buttons[c.signOut]).tap()
        XCTAssertTrue(branch.waitForExistence(timeout: 15), "Signing out did not show the sign-in form")
    }
    private func signIn(_ app: XCUIApplication, _ c: City, _ role: String) {
        let branch = app.textFields["branch"], login = app.textFields["login"], secret = app.secureTextFields["password"]
        XCTAssertTrue(branch.waitForExistence(timeout: 10))
        type(branch, c.branch)
        type(login, "\(role)-\(c.cc)")
        type(secret, password + "\n") // return closes the keyboard, which can cover the button at the largest text
        tap(app, "signIn")
        loaded(app, "\(role)-\(c.cc) did not get to the list")
    }
    private func switchTo(_ c: City, _ role: String) -> XCUIApplication {
        let app = launch(c)
        signOutIfNeeded(app, c)
        signIn(app, c, role)
        return app
    }
    private func openedOffer(_ app: XCUIApplication) throws -> String {
        let screen = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer|' AND NOT identifier ENDSWITH '|'")).firstMatch
        XCTAssertTrue(screen.waitForExistence(timeout: 60), "Sending did not open the offer")
        let parts = screen.identifier.split(separator: "|")
        return try XCTUnwrap(parts.count == 3 ? String(parts[1]) : nil, "Unexpected identifier \(screen.identifier)")
    }
    private func open(_ app: XCUIApplication, _ id: String) {
        let row = el(app, "offer.\(id)")
        reveal(app, row)
        row.tap()
        let screen = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@ AND NOT identifier ENDSWITH '|'", "offer|\(id)|")).firstMatch
        XCTAssertTrue(screen.waitForExistence(timeout: 30), "The offer did not open")
    }
    private func waitStatus(_ app: XCUIApplication, _ id: String, _ status: String, file: StaticString = #filePath, line: UInt = #line) {
        if !el(app, "offer|\(id)|\(status)").waitForExistence(timeout: 60) {
            shot("failed-\(status)")
            XCTFail("The offer did not reach \(status)", file: file, line: line)
        }
    }
    /// The menu shows once signed in, and the spinner goes once the lists have come.
    private func loaded(_ app: XCUIApplication, _ message: String, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(el(app, "settings").waitForExistence(timeout: 40), "\(message): no menu", file: file, line: line)
        wait(for: app.activityIndicators.firstMatch, "exists == false", "\(message): still loading", file: file, line: line)
    }
    private func type(_ field: XCUIElement, _ text: String) {
        field.tap()
        if (field.value(forKey: "hasKeyboardFocus") as? Bool) != true { field.tap() }
        field.typeText(text)
    }
    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }
    private func tap(_ app: XCUIApplication, _ id: String) {
        let e = el(app, id)
        reveal(app, e)
        e.tap()
    }
    private func choose(_ app: XCUIApplication, _ id: String, _ answer: String) {
        let picker = el(app, id)
        reveal(app, picker)
        let button = picker.buttons[answer]
        XCTAssertTrue(button.exists, "\(id) has no answer \(answer)")
        button.tap()
        XCTAssertTrue(button.isSelected, "\(id) did not take the answer \(answer)")
    }
    private func turnOn(_ toggle: XCUIElement, _ c: City) {
        if toggle.value as? String == "1" { return }
        let inner = toggle.switches.firstMatch
        if inner.exists { inner.tap() } else { toggle.tap() }
        if toggle.value as? String != "1" { toggle.coordinate(withNormalizedOffset: CGVector(dx: c.rtl ? 0.06 : 0.94, dy: 0.5)).tap() }
        XCTAssertEqual(toggle.value as? String, "1", "\(toggle.identifier) did not switch on")
    }
    /// Scrolls until the element can be tapped. The drag starts at the edge of the screen, where no control is.
    private func reveal(_ app: XCUIApplication, _ e: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        _ = e.waitForExistence(timeout: 10)
        for up in [true, false] {
            for _ in 0..<15 {
                if e.exists && e.isHittable { return }
                scroll(app, up: up)
            }
        }
        XCTFail("\(e) never came onto the screen", file: file, line: line)
    }
    private func scroll(_ app: XCUIApplication, up: Bool) {
        let a = app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: up ? 0.8 : 0.3))
        let b = app.coordinate(withNormalizedOffset: CGVector(dx: 0.03, dy: up ? 0.4 : 0.7))
        a.press(forDuration: 0.01, thenDragTo: b, withVelocity: .slow, thenHoldForDuration: 0.1)
    }
    private func wait(for e: XCUIElement, _ format: String, _ message: String, file: StaticString = #filePath, line: UInt = #line) {
        let done = XCTNSPredicateExpectation(predicate: NSPredicate(format: format), object: e)
        if XCTWaiter().wait(for: [done], timeout: 60) != .completed { XCTFail(message, file: file, line: line) }
    }
    private func settle() { Thread.sleep(forTimeInterval: 1.5) }
    private func shot(_ name: String) {
        let picture = XCUIScreen.main.screenshot()
        let attachment = XCTAttachment(screenshot: picture)
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
        try? FileManager.default.createDirectory(at: Self.shots, withIntermediateDirectories: true)
        try? picture.pngRepresentation.write(to: Self.shots.appendingPathComponent("\(name).png"))
    }
}
