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
        let lang: String, branch: String, cc: String, message: String, meal: String, give: String, settings: String, others: String
        var rtl: Bool { lang == "ar" }
    }
    static let english = City(lang: "en", branch: "london", cc: "gb", message: "30 plain loaves, baked at 6 this morning, wrapped",
                              meal: "12 boxes of cooked meal, cooked today at 11, sealed, in the fridge", give: "Give food", settings: "Settings", others: "With others now")
    static let arabic = City(lang: "ar", branch: "alexandria", cc: "eg", message: "عندي حوالي أربعين رغيف فينو سادة، طالعين من الفرن النهارده الساعة ستة الصبح ومتغلفين",
                             meal: "١٢ علبة وجبات مطبوخة، اتعملت النهارده الساعة ١١، ومتغلفة وفي التلاجة", give: "قدّم طعامًا", settings: "الإعدادات", others: "عند غيرك الآن")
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
        give(app, c, c.message, picture: "\(p)-02b-give")
        let id = try openedOffer(app)
        shot("\(p)-03-donor-facts")
        let asked = answerQuestions(app, c)
        XCTAssertFalse(asked.contains("temperature"), "Bread was asked for a temperature")
        shot("\(p)-03b-donor-check")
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
        let code = shownCode(app, "handoverCode", "The donor never saw a four digit code")
        shot("\(p)-08-donor-code")

        app = switchTo(c, "volunteer2")
        open(app, id)
        let box = el(app, "code")
        reveal(app, box)
        type(app, box, code)
        choose(app, "torn", false)
        choose(app, "doorSpoil", false)
        shot("\(p)-09-volunteer-handover")
        tap(app, "handover")
        waitStatus(app, id, "PICKED_UP")

        // The second door: the destination finds the food under "Your turn" and reads out its own code.
        app = switchTo(c, "charity")
        tap(app, "inbox")
        XCTAssertTrue(el(app, "note.receive").waitForExistence(timeout: 30), "The charity has no note about the food that is coming")
        shot("\(p)-09b-charity-your-turn")
        tap(app, "note.receive")
        waitStatus(app, id, "PICKED_UP")
        let second = shownCode(app, "arrivalCode", "The charity never saw a four digit code")
        shot("\(p)-09c-charity-arrival-code")

        app = switchTo(c, "volunteer2")
        open(app, id)
        let door = el(app, "arrivalTyped")
        reveal(app, door)
        type(app, door, second)
        shot("\(p)-09d-volunteer-arrive")
        tap(app, "arrive")
        wait(for: el(app, "arrive"), "exists == false", "The arrival code was not taken")

        // One piece less than what came, with a reason.
        app = switchTo(c, "charity")
        open(app, id)
        takeOneLess(app, c, "take.l1")
        tap(app, "choice.damaged")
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

    private func shownCode(_ app: XCUIApplication, _ id: String, _ message: String) -> String {
        let shown = el(app, id)
        reveal(app, shown)
        wait(for: shown, "label MATCHES '^[0-9] [0-9] [0-9] [0-9]$'", message)
        return shown.label.replacingOccurrences(of: " ", with: "")
    }
    /// A counter is one thing for VoiceOver, and for a test too, so its "less" is found by where it is drawn: before the number, 98 points from the middle.
    private func takeOneLess(_ app: XCUIApplication, _ c: City, _ id: String) {
        let counter = el(app, id)
        reveal(app, counter)
        let before = counter.value as? String ?? "", frame = counter.frame
        app.coordinate(withNormalizedOffset: .zero).withOffset(CGVector(dx: frame.midX + (c.rtl ? 98 : -98), dy: frame.minY + 26)).tap()
        XCTAssertTrue(el(app, "why.l1").waitForExistence(timeout: 10), "Taking less did not ask for a reason")
        XCTAssertNotEqual(counter.value as? String ?? "", before, "The count did not change")
    }

    /// Writes an offer on the "Give food" screen and sends it.
    private func give(_ app: XCUIApplication, _ c: City, _ message: String, picture: String? = nil) {
        let field = el(app, "message")
        // On a slow Mac the system's password sheet comes late and takes the first taps.
        for _ in 0..<5 where !field.exists {
            _ = closedPasswordSheet(app)
            app.tabBars.buttons[c.give].tap()
            _ = field.waitForExistence(timeout: 5)
        }
        XCTAssertTrue(field.waitForExistence(timeout: 10), "No place to write an offer")
        type(app, field, message)
        if let picture { shot(picture) }
        tap(app, "send")
    }
    /// Answers one question after the other, the way an honest donor would, until the app asks for the confirmation. Returns what it asked.
    @discardableResult
    private func answerQuestions(_ app: XCUIApplication, _ c: City, pictures: String? = nil) -> [String] {
        var asked: [String] = []
        for _ in 0..<20 {
            if el(app, "confirm").exists { return asked }
            let shown = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'question.'")).firstMatch
            XCTAssertTrue(shown.waitForExistence(timeout: 10), "There is neither a question nor a confirmation")
            let question = String(shown.identifier.dropFirst("question.".count))
            asked.append(question)
            switch question {
            case "keptAs": tap(app, "choice.chilled")
            case "temperature":
                type(app, el(app, "tempC"), "4")
                pick(app, "tempAt", "ago.15", c.rtl ? "قبل ١٥ دقيقة" : "15 minutes ago")
            case "minutesOut": type(app, el(app, "minutesOut"), "0")
            case "made":
                tap(app, "choice.0")
                pick(app, "bakedTime", "half.22", c.rtl ? "١١:٠٠ ص" : "11:00")
            case "date": pick(app, "label", "label.none", c.rtl ? "لا يوجد ملصق تاريخ" : "No date label")
            case "allergens":
                tap(app, "allergen.gluten_wheat")
                XCTAssertTrue(el(app, "allergen.gluten_wheat").isSelected, "Wheat was not ticked")
            case "fillings": pick(app, "fillings", "", c.rtl ? "سادة، بدون حشو" : "Plain, no filling")
            case "amount": type(app, el(app, "quantity"), "12"); pick(app, "unit", "unit.box", c.rtl ? "علبة" : "boxes")
            case "item": tap(app, "choice.other")
            default: choose(app, "ask.\(question)", question == "packaged")
            }
            if let pictures { shot("\(pictures)-\(question)") }
            tap(app, "next")
            wait(for: el(app, "question.\(question)"), "exists == false", "The question \(question) did not go away")
        }
        XCTFail("The questions never ended: \(asked)")
        return asked
    }
    /// A choice from a menu, by its name in the code or, where the system drops that, by its words.
    private func pick(_ app: XCUIApplication, _ menu: String, _ id: String, _ words: String) {
        tap(app, menu)
        let item = app.buttons.matching(identifier: id.isEmpty ? "-" : id).firstMatch, named = app.buttons.matching(NSPredicate(format: "label CONTAINS %@", words)).firstMatch
        _ = named.waitForExistence(timeout: 3)
        // The hours of a day are longer than the screen, and only what shows of them is there.
        for _ in 0..<10 {
            for choice in [item, named] where choice.waitForExistence(timeout: 1) && choice.isHittable { choice.tap(); return }
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.7)).press(forDuration: 0.05, thenDragTo: app.coordinate(withNormalizedOffset: CGVector(dx: 0.45, dy: 0.4)), withVelocity: .slow, thenHoldForDuration: 0.2)
        }
        XCTFail("The menu \(menu) has no \(words)")
    }

    // MARK: Food that is not bread

    /// A cooked meal is asked for its temperature, and no rule clears it alone: a dispatcher looks first.
    func testCookedMealIsMeasured() throws {
        continueAfterFailure = false
        for c in [Self.english, Self.arabic] {
            var app = launch(c)
            signOutIfNeeded(app, c)
            signIn(app, c, "donor")
            give(app, c, c.meal)
            let id = try openedOffer(app)
            let asked = answerQuestions(app, c, pictures: "\(c.lang)-50-meal")
            for question in ["temperature", "minutesOut"] { XCTAssertTrue(asked.contains(question), "A cooked meal was not asked for \(question): \(asked)") }
            shot("\(c.lang)-51-meal-check")
            tap(app, "confirm")
            waitStatus(app, id, "ON_HOLD")
            shot("\(c.lang)-52-meal-on-hold")

            app = switchTo(c, "dispatcher")
            open(app, id)
            let look = el(app, "look.ok")
            reveal(app, look)
            shot("\(c.lang)-53-meal-look")
            look.tap()
            waitStatus(app, id, "IN_REVIEW")
            // Whoever looked at the food may not approve it as well.
            XCTAssertFalse(el(app, "approve").waitForExistence(timeout: 2), "The dispatcher who looked at the food can also approve it")
            app = switchTo(c, "dispatcher2")
            open(app, id)
            tap(app, "approve")
            waitStatus(app, id, "OFFERED")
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
            app.swipeUp()
            audit(app, "\(c.lang) offer, moved up")
        }
    }

    /// The pages that came with the second door, for the destination: its notes, its code, and signing without the volunteer.
    func testAuditOfTheSecondDoor() throws {
        continueAfterFailure = true
        for c in [Self.english, Self.arabic] {
            let offers = ask("GET", "v1/offers?state=open", token: serverToken(c, "charity"))["offers"] as? [[String: Any]] ?? []
            let id = try XCTUnwrap(offers.first { $0["status"] as? String == "PICKED_UP" }?["id"] as? String, "The sample data has no food on its way")
            let app = launch(c)
            signOutIfNeeded(app, c)
            signIn(app, c, "charity")
            tap(app, "inbox")
            let back = app.navigationBars.buttons.element(boundBy: 0)
            XCTAssertTrue(back.waitForExistence(timeout: 10), "The notes did not open")
            audit(app, "\(c.lang) your turn")
            back.tap()
            open(app, id)
            _ = shownCode(app, "arrivalCode", "The charity never saw a four digit code")
            audit(app, "\(c.lang) arrival code")
            tap(app, "alone")
            reveal(app, el(app, "arrived"))
            shot("\(c.lang)-60-charity-signs-alone")
            audit(app, "\(c.lang) signing alone")
        }
    }

    private func audit(_ app: XCUIApplication, _ place: String) {
        _ = closedPasswordSheet(app)
        settle() // a screen still sliding or fading in reads as faint text that is not on the screen
        settle()
        // Text that is half under the clock, the bar or the buttons at the bottom cannot be measured. Such a screen is moved and audited again.
        let edges = [app.tabBars.firstMatch, el(app, "foot")].filter { $0.exists }.map { $0.frame.minY }, bottom = (edges.min() ?? app.frame.maxY) - 20
        // One kind at a time: all at once takes a slow Mac longer than the audit may take.
        for kind in [XCUIAccessibilityAuditType.contrast, .dynamicType, .textClipped, .all.subtracting([.contrast, .dynamicType, .textClipped])] {
            func run() throws {
                try app.performAccessibilityAudit(for: kind) { issue in
                    if issue.auditType == .contrast, let element = issue.element, element.frame.maxY > bottom || element.frame.minY < 64 || !element.isHittable { return true }
                    XCTFail("\(place): \(issue.compactDescription). \(issue.detailedDescription) (\(issue.element?.debugDescription.prefix(160) ?? "no element"))")
                    return true // recorded above, with the place it was found
                }
            }
            do { try run() } catch {
                settle()
                do { try run() } catch { XCTFail("\(place): the audit did not run: \(error)") }
            }
        }
    }

    // MARK: Dark mode, and what VoiceOver would read

    /// Some simulated iPhones stay light when they are told to turn dark. Apple's own Settings shows whether this one does.
    /// If it does, the app has to follow it. If it does not, the app is asked for dark by itself, and only that is checked.
    func testDarkMode() throws {
        continueAfterFailure = true
        XCUIDevice.shared.appearance = .dark
        addTeardownBlock { @MainActor in XCUIDevice.shared.appearance = .light }
        let settings = XCUIApplication(bundleIdentifier: "com.apple.Preferences")
        settings.launch()
        settle()
        let isPhoneDark = isDark()
        settings.terminate()
        print("Dark check: the simulated iPhone \(isPhoneDark ? "turned dark" : "stayed light")")
        for c in [Self.english, Self.arabic] {
            let app = launch(c, extra: isPhoneDark ? [] : ["-look", "dark"])
            settle()
            XCTAssertTrue(isDark(), "The app is not dark")
            signOutIfNeeded(app, c)
            settle()
            shot("\(c.lang)-40-dark-sign-in")
            audit(app, "\(c.lang) dark sign in")
            signIn(app, c, "donor")
            settle()
            shot("\(c.lang)-41-dark-donor-home")
            audit(app, "\(c.lang) dark donor home")
            app.swipeUp()
            audit(app, "\(c.lang) dark donor home, moved up")
            app.swipeDown()
            // VoiceOver reads names, not pictures: the bar has three named places, and an offer is read as one line.
            XCTAssertEqual(app.tabBars.buttons.count, 3)
            let row = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer.'")).firstMatch
            reveal(app, row)
            XCTAssertFalse(row.label.isEmpty, "An offer on the list has nothing for VoiceOver to read")
            row.tap()
            XCTAssertTrue(app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'offer|' AND NOT identifier ENDSWITH '|'")).firstMatch.waitForExistence(timeout: 30))
            settle()
            shot("\(c.lang)-42-dark-offer")
            audit(app, "\(c.lang) dark offer")
            app.swipeUp()
            audit(app, "\(c.lang) dark offer, moved up")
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
        give(app, c, "12 plain rolls, baked at 6 this morning, wrapped")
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

    private static var failures: [String: Int] = [:]
    /// The first two failures of a test leave a picture of the screen they happened on.
    nonisolated override func record(_ issue: XCTIssue) {
        let test = name.split(separator: " ").last.map { String($0.dropLast()) } ?? "test"
        if Thread.isMainThread { MainActor.assumeIsolated { StillwarmUITests.keepFailure(test) } }
        print("Noted: \(issue.compactDescription)")
        super.record(issue)
    }
    private static func keepFailure(_ test: String) {
        let count = failures[test, default: 0] + 1
        failures[test] = count
        guard count <= 2 else { return }
        try? FileManager.default.createDirectory(at: shots, withIntermediateDirectories: true)
        try? XCUIScreen.main.screenshot().pngRepresentation.write(to: shots.appendingPathComponent("failed-\(test)-\(count).png"))
    }
    /// The mean brightness of the whole screen.
    private func isDark() -> Bool {
        guard let picture = XCUIScreen.main.screenshot().image.cgImage,
              let dot = CGContext(data: nil, width: 1, height: 1, bitsPerComponent: 8, bytesPerRow: 4, space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
        dot.interpolationQuality = .high
        dot.draw(picture, in: CGRect(x: 0, y: 0, width: 1, height: 1))
        guard let bytes = dot.data?.assumingMemoryBound(to: UInt8.self) else { return false }
        return (Int(bytes[0]) + Int(bytes[1]) + Int(bytes[2])) / 3 < 110
    }
    private func launch(_ c: City, extra: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-lang", c.lang, "-noPasswordSheet", "YES"] + extra
        waiting(true)
        app.launch()
        waiting(false)
        return app
    }
    /// While a test waits for the app to answer there is a file. When that file grows old, the workflow writes down what the app is busy with.
    private func waiting(_ now: Bool) {
        guard let file = ProcessInfo.processInfo.environment["STILLWARM_WAITING"] else { return }
        if now { FileManager.default.createFile(atPath: file, contents: nil) } else { try? FileManager.default.removeItem(atPath: file) }
    }
    private func signOutIfNeeded(_ app: XCUIApplication, _ c: City) {
        waiting(true)
        defer { waiting(false) }
        let branch = app.textFields["branch"]
        if branch.waitForExistence(timeout: 8) { return }
        let settings = app.tabBars.buttons[c.settings]
        XCTAssertTrue(settings.waitForExistence(timeout: 40), "Neither the sign-in form nor the bar appeared")
        settings.tap()
        tap(app, "signOut")
        XCTAssertTrue(branch.waitForExistence(timeout: 15), "Signing out did not show the sign-in form")
    }
    private func signIn(_ app: XCUIApplication, _ c: City, _ role: String) {
        let branch = app.textFields["branch"], login = app.textFields["login"], secret = el(app, "password")
        XCTAssertTrue(branch.waitForExistence(timeout: 10))
        // Return goes to the next field, and from the last one it signs in. With the keyboard open the next field can be under the button.
        type(app, branch, c.branch + "\n")
        type(app, login, "\(role)-\(c.cc)\n")
        // The words are read back first, because a slow Mac loses letters. It loses keys too, so a form that is still there is sent again, twice at most.
        for turn in 1...3 {
            if secret.value as? String != password { type(app, secret, password) }
            if hasFocus(secret) { secret.typeText("\n") } else { tap(app, "signIn") }
            closePasswordSheet(app)
            if app.tabBars.firstMatch.waitForExistence(timeout: 90) || !secret.exists { break }
            print("Noted: the form was still there after try \(turn). The texts are \(app.staticTexts.allElementsBoundByIndex.prefix(12).map { $0.label })")
        }
        loaded(app, "\(role)-\(c.cc) did not get to the list")
    }
    /// iOS offers to save a password after each sign-in, in a sheet that belongs to the system and covers the app. On a slow Mac it can
    /// come half a minute late, so whoever finds something covered looks for it again.
    private func closePasswordSheet(_ app: XCUIApplication) {
        let until = Date(timeIntervalSinceNow: 3)
        while Date() < until { if closedPasswordSheet(app) { return }; Thread.sleep(forTimeInterval: 0.5) }
    }
    private func closedPasswordSheet(_ app: XCUIApplication) -> Bool {
        let names = NSPredicate(format: "label IN %@", ["Not Now", "ليس الآن"])
        for owner in [XCUIApplication(bundleIdentifier: "com.apple.springboard"), app] {
            let no = owner.buttons.matching(names).firstMatch
            if no.exists, no.isHittable { no.tap(); _ = no.waitForNonExistence(timeout: 5); return true }
        }
        return false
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
    /// The bar at the bottom shows once signed in, and the spinner goes once the lists have come.
    private func loaded(_ app: XCUIApplication, _ message: String, file: StaticString = #filePath, line: UInt = #line) {
        waiting(true)
        defer { waiting(false) }
        if !app.tabBars.firstMatch.waitForExistence(timeout: 40) { shot("failed-loaded") }
        XCTAssertTrue(app.tabBars.firstMatch.exists, "\(message): no bar at the bottom", file: file, line: line)
        wait(for: app.activityIndicators.firstMatch, "exists == false", "\(message): still loading", file: file, line: line)
    }
    private func type(_ app: XCUIApplication, _ field: XCUIElement, _ text: String) {
        for _ in 0..<4 where !hasFocus(field) { Thread.sleep(forTimeInterval: 0.5) }
        for _ in 0..<3 where !hasFocus(field) {
            if !field.isHittable { _ = closedPasswordSheet(app) }
            field.tap()
            Thread.sleep(forTimeInterval: 0.5)
        }
        // A keyboard that is still sliding in loses letters.
        _ = app.keyboards.firstMatch.waitForExistence(timeout: 5)
        Thread.sleep(forTimeInterval: 1)
        field.typeText(text)
        guard field.elementType != .secureTextField, !text.hasSuffix("\n") else { return }
        for _ in 0..<3 {
            guard let got = field.value as? String, got.count < text.count else { return }
            field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: got.count))
            field.typeText(text)
        }
    }
    private func hasFocus(_ field: XCUIElement) -> Bool { (field.value(forKey: "hasKeyboardFocus") as? Bool) == true }
    private func el(_ app: XCUIApplication, _ id: String) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: id).firstMatch
    }
    private func tap(_ app: XCUIApplication, _ id: String) {
        let e = el(app, id)
        reveal(app, e)
        e.tap()
    }
    private func choose(_ app: XCUIApplication, _ id: String, _ yes: Bool) {
        let group = el(app, id)
        reveal(app, group)
        let button = group.buttons["choice.\(yes ? "yes" : "no")"]
        XCTAssertTrue(button.exists, "\(id) has no such answer")
        reveal(app, button)
        button.tap()
        XCTAssertTrue(button.isSelected, "\(id) did not take the answer")
    }
    /// Scrolls until the element can be tapped. The drag starts at the edge of the screen, where no control is.
    private func reveal(_ app: XCUIApplication, _ e: XCUIElement, file: StaticString = #filePath, line: UInt = #line) {
        _ = e.waitForExistence(timeout: 10)
        for up in [true, false] {
            for _ in 0..<15 {
                if e.exists && e.isHittable { return }
                if closedPasswordSheet(app) { continue }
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
        if XCTWaiter().wait(for: [done], timeout: 180) != .completed { XCTFail(message, file: file, line: line) }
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
