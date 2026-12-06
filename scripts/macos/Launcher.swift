import AppKit
import Foundation
import Darwin

// The command-line switch is also used by the isolated native-app smoke test.
let noOpen = CommandLine.arguments.contains("--no-open")

// This launcher is compiled on a Mac. Node stays in Contents/MacOS and all
// application resources are resolved inside the bundle, even when relocated.
func showFailure(_ message: String, logURL: URL? = nil) {
    if noOpen {
        let details = message + (logURL.map { "\nLog: " + $0.path } ?? "") + "\n"
        FileHandle.standardError.write(Data(details.utf8))
        return
    }
    let application = NSApplication.shared
    application.setActivationPolicy(.accessory)
    application.activate(ignoringOtherApps: true)
    let alert = NSAlert()
    alert.alertStyle = .warning
    alert.messageText = "HomeKanBan for Mac couldn't start"
    alert.informativeText = message + (logURL.map { "\n\nDetails are saved in:\n" + $0.path } ?? "")
    alert.addButton(withTitle: "OK")
    alert.runModal()
}

func launchHomeKanban() -> Int32 {
    guard let resources = Bundle.main.resourceURL,
          let launcher = Bundle.main.executableURL else {
        showFailure("The application bundle is incomplete. Build or copy the complete HomeKanBan for Mac.app again.")
        return 1
    }
    let runtime = launcher.deletingLastPathComponent().appendingPathComponent("node")
    let server = resources.appendingPathComponent("app/server.js")
    let files = FileManager.default
    guard files.isExecutableFile(atPath: runtime.path), files.fileExists(atPath: server.path) else {
        showFailure("The bundled runtime or application files are missing or cannot be opened. Build or copy the complete HomeKanBan for Mac.app again.")
        return 1
    }

    let logDirectory: URL
    if let configured = ProcessInfo.processInfo.environment["HOMEKANBAN_LOG_DIRECTORY"], !configured.isEmpty {
        guard configured.hasPrefix("/") else {
            showFailure("HOMEKANBAN_LOG_DIRECTORY must be an absolute folder path.")
            return 1
        }
        logDirectory = URL(fileURLWithPath: configured, isDirectory: true)
    } else {
        logDirectory = files.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/HomeKanban", isDirectory: true)
    }
    let logURL = logDirectory.appendingPathComponent("launcher.log")
    let log: FileHandle
    do {
        try files.createDirectory(at: logDirectory, withIntermediateDirectories: true,
                                  attributes: [.posixPermissions: 0o700])
        if !files.fileExists(atPath: logURL.path) {
            guard files.createFile(atPath: logURL.path, contents: nil,
                                   attributes: [.posixPermissions: 0o600]) else {
                showFailure("HomeKanBan for Mac could not create its startup log in your user Library folder.")
                return 1
            }
        }
        log = try FileHandle(forWritingTo: logURL)
        _ = try log.seekToEnd()
        try log.write(contentsOf: Data("\nHomeKanBan for Mac 0.18.99 launch: \(Date())\n".utf8))
    } catch {
        showFailure("HomeKanBan for Mac could not open its startup log. Check that your user Library folder is writable.")
        return 1
    }
    defer { try? log.close() }

    let process = Process()
    process.executableURL = runtime
    process.arguments = [server.path] + (noOpen ? ["--no-open"] : [])
    process.currentDirectoryURL = resources
    process.standardInput = FileHandle.nullDevice
    process.standardOutput = log
    process.standardError = log
    do {
        try process.run()
    } catch {
        try? log.write(contentsOf: Data("Unable to launch the bundled Node runtime: \(error)\n".utf8))
        showFailure("The bundled runtime could not be started. This build requires an Apple Silicon Mac with macOS 13.5 or later.", logURL: logURL)
        return 1
    }

    // Catch immediate startup errors, while allowing a healthy server to keep
    // running after this small launcher exits. The server handles reopening an
    // existing instance and provides its own Exit button.
    let deadline = Date().addingTimeInterval(2)
    while process.isRunning && Date() < deadline {
        Thread.sleep(forTimeInterval: 0.05)
    }
    if !process.isRunning && process.terminationStatus != 0 {
        showFailure("HomeKanBan for Mac stopped during startup. Check the startup log before trying again.", logURL: logURL)
        return 1
    }
    return 0
}

exit(launchHomeKanban())
