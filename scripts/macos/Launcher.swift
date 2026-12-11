import AppKit
import Foundation
import Security
import Darwin

let noOpen = CommandLine.arguments.contains("--no-open")
let productName = "AI Anode for Mac"
let productVersion = "0.1.10-mac.2"
let bundleIdentifier = "org.inspekhome.aianode"

func showFailure(_ message: String, logURL: URL? = nil) {
    let details = message + (logURL.map { "\n\nDetails are saved in:\n" + $0.path } ?? "")
    if noOpen {
        FileHandle.standardError.write(Data((details + "\n").utf8))
        return
    }
    NSApplication.shared.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.alertStyle = .warning
    alert.messageText = productName
    alert.informativeText = details
    alert.addButton(withTitle: "OK")
    alert.runModal()
}

func randomToken() throws -> String {
    var bytes = [UInt8](repeating: 0, count: 32)
    guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else {
        throw NSError(domain: bundleIdentifier, code: 1, userInfo: [NSLocalizedDescriptionKey: "Unable to create a private local session."])
    }
    return bytes.map { String(format: "%02x", $0) }.joined()
}

func identityProcess(port: Int) -> Int? {
    let semaphore = DispatchSemaphore(value: 0)
    var processId: Int? = nil
    var request = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/app-identity")!)
    request.timeoutInterval = 0.5
    let task = URLSession.shared.dataTask(with: request) { data, response, _ in
        if let response = response as? HTTPURLResponse, response.statusCode == 200,
           let data = data, data.count < 32768,
           let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
            if body["appId"] as? String == "ai-anode" { processId = body["processId"] as? Int }
        }
        semaphore.signal()
    }
    task.resume()
    if semaphore.wait(timeout: .now() + 1) == .timedOut { task.cancel(); return nil }
    return processId
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    let server: Process
    let runtime: URL
    let serverFile: URL
    let resources: URL
    let environment: [String: String]
    let log: FileHandle
    let logURL: URL
    let port: Int
    let token: String
    var quitting = false
    var quitRecoveryToken: String?
    var reopenProcesses = [Process]()

    init(server: Process, runtime: URL, serverFile: URL, resources: URL,
         environment: [String: String], log: FileHandle, logURL: URL, port: Int, token: String) {
        self.server = server; self.runtime = runtime; self.serverFile = serverFile
        self.resources = resources; self.environment = environment; self.log = log
        self.logURL = logURL; self.port = port; self.token = token
    }

    func applicationDidFinishLaunching(_ notification: Notification) {
        let menu = NSMenu()
        let applicationItem = NSMenuItem()
        menu.addItem(applicationItem)
        let applicationMenu = NSMenu(title: productName)
        let about = NSMenuItem(title: "About " + productName, action: #selector(aboutApp), keyEquivalent: "")
        about.target = self; applicationMenu.addItem(about)
        let open = NSMenuItem(title: "Open Workspace", action: #selector(openWorkspace), keyEquivalent: "o")
        open.target = self; applicationMenu.addItem(open)
        applicationMenu.addItem(NSMenuItem.separator())
        let quit = NSMenuItem(title: "Quit " + productName, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        applicationMenu.addItem(quit)
        applicationItem.submenu = applicationMenu
        NSApplication.shared.mainMenu = menu
        server.terminationHandler = { [weak self] _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if self.quitting { NSApplication.shared.reply(toApplicationShouldTerminate: true) }
                else { NSApplication.shared.terminate(nil) }
            }
        }
        if !server.isRunning { NSApplication.shared.terminate(nil) }
    }

    @objc func aboutApp() {
        NSApplication.shared.orderFrontStandardAboutPanel(options: [
            .applicationName: productName, .applicationVersion: productVersion,
            .credits: NSAttributedString(string: "Local Mac preview. AI arrows require inspector review.")
        ])
    }

    @objc func openWorkspace() {
        guard server.isRunning, !quitting else { return }
        // The server probes the independent app identity before opening its
        // dedicated browser profile; it does not create a second workspace.
        let process = Process()
        process.executableURL = runtime
        process.arguments = [serverFile.path]
        process.currentDirectoryURL = resources
        process.environment = environment
        process.standardInput = FileHandle.nullDevice
        process.standardOutput = log; process.standardError = log
        do { try process.run(); reopenProcesses.removeAll { !$0.isRunning }; reopenProcesses.append(process) }
        catch { showFailure("The workspace could not be reopened. Your saved reports remain on this Mac.", logURL: logURL) }
    }

    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        openWorkspace(); return true
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard server.isRunning else { return .terminateNow }
        if quitting { return .terminateCancel }
        quitting = true
        var request = URLRequest(url: URL(string: "http://127.0.0.1:\(port)/api/native-quit")!)
        request.httpMethod = "POST"
        request.timeoutInterval = 25
        request.setValue(token, forHTTPHeaderField: "X-AI-Anode-Token")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        let body = quitRecoveryToken.map { ["recoveryToken": $0] } ?? [:]
        quitRecoveryToken = nil
        request.httpBody = try? JSONSerialization.data(withJSONObject: body)
        // Browser clients confirm drafts and saves first. A timeout or refusal
        // leaves both the native app and server running; no process is killed.
        URLSession.shared.dataTask(with: request) { [weak self] data, response, error in
            DispatchQueue.main.async {
                guard let self = self else { return }
                if !self.server.isRunning { sender.reply(toApplicationShouldTerminate: true); return }
                if let response = response as? HTTPURLResponse, response.statusCode == 200 {
                    // Wait for Node to drain accepted requests and close its DB.
                    // The termination handler completes application termination.
                    return
                }
                self.quitting = false
                sender.reply(toApplicationShouldTerminate: false)
                var message = "The workspace could not confirm a safe quit. Open Workspace, finish or cancel pending edits, then use Exit AI Anode."
                if let data = data, data.count < 32768,
                   let body = try? JSONSerialization.jsonObject(with: data) as? [String: Any] {
                    if let detail = body["error"] as? String, !detail.isEmpty { message = detail }
                    if let recovery = body["recovery"] as? [String: Any],
                       let token = recovery["token"] as? String,
                       let count = recovery["windowCount"] as? Int {
                        let alert = NSAlert()
                        alert.alertStyle = .warning
                        alert.messageText = "Recover and Quit?"
                        alert.informativeText = "\(count) workspace window(s) did not respond. If any AI Anode window is still open, cancel and save or close its edits first. If the browser crashed or the window is already closed, you can recover and quit.\n\nUnsaved edits in unresponsive windows may be lost. Your saved reports will be kept."
                        alert.addButton(withTitle: "Cancel")
                        alert.addButton(withTitle: "Recover and Quit")
                        NSApplication.shared.activate(ignoringOtherApps: true)
                        if alert.runModal() == .alertSecondButtonReturn {
                            self.quitRecoveryToken = token
                            sender.terminate(nil)
                        }
                        return
                    }
                }
                if error != nil { message += " The application has been left running." }
                showFailure(message)
            }
        }.resume()
        return .terminateLater
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
}

func launch() -> Int32 {
    let files = FileManager.default
    guard let resources = Bundle.main.resourceURL, let executable = Bundle.main.executableURL else {
        showFailure("The application bundle is incomplete."); return 1
    }
    if !noOpen, let existing = NSRunningApplication.runningApplications(withBundleIdentifier: bundleIdentifier)
        .first(where: { $0.processIdentifier != getpid() }) {
        existing.activate(options: [.activateIgnoringOtherApps]); return 0
    }
    let runtime = executable.deletingLastPathComponent().appendingPathComponent("node")
    let serverFile = resources.appendingPathComponent("app/server.js")
    guard files.isExecutableFile(atPath: runtime.path), files.fileExists(atPath: serverFile.path) else {
        showFailure("Copy the complete AI Anode for Mac.app. Its bundled runtime or resources are missing."); return 1
    }
    var environment = ProcessInfo.processInfo.environment
    guard let port = Int(environment["AI_ANODE_PORT"] ?? "38474"), (1...65535).contains(port) else {
        showFailure("AI_ANODE_PORT must be a valid local port number."); return 1
    }
    let token: String
    do { token = try environment["AI_ANODE_SESSION_TOKEN"] ?? randomToken() }
    catch { showFailure(error.localizedDescription); return 1 }
    environment["AI_ANODE_SESSION_TOKEN"] = token
    let logDirectory: URL
    if let configured = environment["AI_ANODE_LOG_DIRECTORY"], !configured.isEmpty {
        guard configured.hasPrefix("/") else { showFailure("AI_ANODE_LOG_DIRECTORY must be an absolute folder path."); return 1 }
        logDirectory = URL(fileURLWithPath: configured, isDirectory: true)
    } else {
        logDirectory = files.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/AIAnode", isDirectory: true)
    }
    let logURL = logDirectory.appendingPathComponent("launcher.log")
    let log: FileHandle
    do {
        try files.createDirectory(at: logDirectory, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        if !files.fileExists(atPath: logURL.path) {
            guard files.createFile(atPath: logURL.path, contents: nil, attributes: [.posixPermissions: 0o600]) else {
                showFailure("The private startup log could not be created."); return 1
            }
        }
        log = try FileHandle(forWritingTo: logURL); _ = try log.seekToEnd()
        try log.write(contentsOf: Data("\n\(productName) \(productVersion) launch: \(Date())\n".utf8))
    } catch { showFailure("The startup log could not be opened in your user Library folder."); return 1 }
    defer { try? log.close() }
    let process = Process()
    process.executableURL = runtime
    process.arguments = [serverFile.path] + (noOpen ? ["--no-open"] : [])
    process.environment = environment; process.currentDirectoryURL = resources
    process.standardInput = FileHandle.nullDevice; process.standardOutput = log; process.standardError = log
    do { try process.run() }
    catch { showFailure("The runtime could not start. This build requires Apple Silicon and macOS 13.5 or newer.", logURL: logURL); return 1 }
    let deadline = Date().addingTimeInterval(12)
    var ready = false
    var ownsServer = false
    while Date() < deadline {
        if !process.isRunning && process.terminationStatus != 0 { break }
        if let processId = identityProcess(port: port) {
            if processId == Int(process.processIdentifier) { ready = true; ownsServer = true; break }
            // Do not return while a duplicate child is still probing. Otherwise
            // it could start a second workspace after the existing app quits.
            if !process.isRunning && process.terminationStatus == 0 { ready = true; break }
        }
        Thread.sleep(forTimeInterval: 0.1)
    }
    guard ready else { showFailure("The workspace did not start. Check the startup log before trying again.", logURL: logURL); return 1 }
    if noOpen { return 0 }
    // An existing command-line instance owns its own session. Its browser has
    // already reopened; do not take over or attempt to terminate that instance.
    if !ownsServer { return 0 }
    if !process.isRunning { return process.terminationStatus }
    let application = NSApplication.shared
    application.setActivationPolicy(.regular)
    let delegate = AppDelegate(server: process, runtime: runtime, serverFile: serverFile, resources: resources,
                               environment: environment, log: log, logURL: logURL, port: port, token: token)
    application.delegate = delegate
    withExtendedLifetime(delegate) { application.run() }
    return 0
}

exit(launch())
