import ServiceManagement
import SwiftUI
import WebKit

@MainActor
final class Workspace: NSObject, ObservableObject, WKNavigationDelegate, WKScriptMessageHandler {
  static let shared = Workspace()
  let connection: Connection
  @Published var settings = Configuration()
  @Published var status = ""
  @Published var busy = false
  @Published var board: WKWebView?
  @Published var updating = false
  @Published var updateStatus = ""
  @Published var login = SMAppService.mainApp.status == .enabled
  @Published var configuring = false
  @Published var loginNotice = ""
  @Published var offline = false
  @Published var requestCount = 0
  var minimizeHost = false
  private var pending: URL?
  private var membershipFile: URL?
  private var lastCheck = Date.distantPast
  private var reconnecting = false
  private var stopping = false
  private var retryAt: Date?
  private var configFile: URL { connection.folder.appendingPathComponent("connection.json") }
  var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "" }

  override convenience init() {
    let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[
      0
    ].appendingPathComponent("Dreamwork")
    self.init(
      connection: Connection(
        folder: support,
        service: Bundle.main.bundleURL.appendingPathComponent("Contents/MacOS/dreamwork-service")))
  }
  init(connection: Connection) {
    self.connection = connection
    super.init()
    let prior = try? Data(contentsOf: configFile)
    if let prior, let saved = try? JSONDecoder().decode(Configuration.self, from: prior) {
      settings = saved
      Task { await start(saved, restoring: true) }
    }
    Task {
      while true {
        try? await Task.sleep(for: .seconds(10))
        if busy || configuring || stopping { continue }
        if board == nil, let retryAt, Date() >= retryAt {
          await start(settings, restoring: true)
        }
        if board != nil && (!connection.alive || reconnecting) {
          await restore()
        }
        if settings.mode == .host && board != nil && !offline {
          await checkInbox()
        }
        if settings.automatic && board != nil && !updating && !offline {
          if pending != nil {
            await install()
          } else if Date().timeIntervalSince(lastCheck) > 14400 {
            await check()
          }
        }
      }
    }
  }
  private func checkInbox() async {
    guard let url = connection.endpoint,
      let key = try? String(contentsOf: connection.ownerFile, encoding: .utf8)
    else { return }
    var request = URLRequest(url: url.appendingPathComponent("api/v1/workspace"))
    request.timeoutInterval = 3
    request.setValue(
      "Bearer " + key.trimmingCharacters(in: .whitespacesAndNewlines),
      forHTTPHeaderField: "Authorization")
    guard let (bytes, _) = try? await URLSession.shared.data(for: request),
      let content = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
      let items = content["requests"] as? [[String: Any]]
    else { return }
    requestCount = items.count
  }
  @Published var workerMessage = ""
  @Published var workerActive = false
  private var worker: Process?
  private var permit: URL?
  var runsFolder: URL { connection.folder.appendingPathComponent("Runs") }

  func stopWorker() {
    if let permit { try? FileManager.default.removeItem(at: permit) }
    if workerActive { workerMessage = "Stopping this Mac…" }
  }

  private func offer(_ body: [String: String], vault: URL) {
    guard !workerActive, !busy, !stopping, !configuring,
      let repo = body["repository"], let sender = body["sender"], let person = body["person"],
      let project = body["project"], let label = body["label"],
      let bytes = try? Data(contentsOf: vault),
      let session = try? JSONSerialization.jsonObject(with: bytes) as? [String: Any],
      let key = session["active"] as? String, !key.isEmpty, session["current"] as? String == project
    else { return }
    let codexPaths = [
      "/opt/homebrew/bin/codex", "/usr/local/bin/codex",
      "/Applications/Codex.app/Contents/Resources/codex",
      "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex",
    ]
    guard let codex = codexPaths.first(where: FileManager.default.isExecutableFile(atPath:)) else {
      workerMessage = "Install and sign in to Codex CLI on this Mac first."
      return
    }
    let chooser = NSOpenPanel()
    chooser.canChooseDirectories = true
    chooser.canChooseFiles = false
    chooser.prompt = "Select checkout"
    chooser.message =
      "Choose the trusted local checkout of \(repo). Dreamwork will copy its committed HEAD."
    guard chooser.runModal() == .OK, let source = chooser.url else { return }
    let consent = NSAlert()
    consent.messageText = "Make this Mac free for \(person)?"
    consent.informativeText = """
      Allow \(person) or their agent to start one Codex run for \(repo) in the next 15 minutes. Only allow a trusted teammate.

      Codex uses your account and may read local files. It works in a separate clone for up to 20 minutes. Dreamwork shares the Mac label, starting commit and run status. Review edits and logs locally before sharing.
      """
    consent.addButton(withTitle: "Cancel")
    consent.addButton(withTitle: "Mark free")
    guard consent.runModal() == .alertSecondButtonReturn, !workerActive else { return }
    let id = UUID().uuidString.lowercased()
    let permission = connection.folder.appendingPathComponent(id + ".permit")
    var config: [String: Any] = [
      "source": source.path, "repository": repo, "sender": sender, "person": person,
      "project": project,
      "key": key, "label": label, "port": Int(settings.port) ?? 8767,
      "destination": runsFolder.appendingPathComponent(id).path,
      "codex": codex, "permit": permission.path,
    ]
    if settings.remote { config["host"] = settings.local.host }
    do {
      try savePrivate(Data(), to: permission)
      let data = try JSONSerialization.data(withJSONObject: config)
      let p = Process()
      let pipe = Pipe()
      p.executableURL = connection.service
      p.arguments = ["local-worker"]
      p.standardInput = pipe
      p.standardOutput = FileHandle.nullDevice
      p.standardError = FileHandle.nullDevice
      p.terminationHandler = { proc in
        let code = proc.terminationStatus
        Task { @MainActor in
          try? FileManager.default.removeItem(at: permission)
          self.permit = nil
          self.worker = nil
          self.workerActive = false
          switch code {
          case 0: self.workerMessage = "Codex finished. Review the local clone and log in Runs."
          case 3: self.workerMessage = "This Mac is no longer free."
          case 4:
            self.workerMessage = "Check the selected repository, its GitHub origin and teammate."
          default:
            self.workerMessage =
              "The run could not finish. Check the checkout, connection and Codex login."
          }
        }
      }
      try p.run()
      worker = p
      permit = permission
      workerActive = true
      workerMessage = "\(label) · One Codex task for \(person) on \(repo)"
      try pipe.fileHandleForWriting.write(contentsOf: data)
      try pipe.fileHandleForWriting.close()
    } catch {
      try? FileManager.default.removeItem(at: permission)
      workerMessage = "Could not start the local worker."
    }
  }

  func shutdown() {
    stopWorker()
    stopping = true
    if let pending {
      try? FileManager.default.removeItem(at: pending.deletingLastPathComponent())
      self.pending = nil
    }
    connection.stop()
  }
  func setLogin(_ enabled: Bool) {
    do {
      if enabled {
        try SMAppService.mainApp.register()
      } else {
        try SMAppService.mainApp.unregister()
      }
      loginNotice =
        SMAppService.mainApp.status == .requiresApproval
        ? "Approve Dreamwork under Login Items in System Settings." : ""
    } catch { loginNotice = error.localizedDescription }
    login = SMAppService.mainApp.status == .enabled
  }

  func cancelRetry() { retryAt = nil }
  func start(_ config: Configuration, restoring: Bool = false) async {
    guard !busy, !stopping else { return }
    retryAt = nil
    busy = true
    status = config.mode == .host ? "Starting your workspace…" : "Connecting to your host…"
    defer { busy = false }
    do {
      try config.validate()
      if board != nil && config.mode == settings.mode && config.host == settings.host
        && config.published == settings.published && config.usesSSH == settings.usesSSH
        && config.port == settings.port && config.remotePort == settings.remotePort
      {
        try savePrivate(JSONEncoder().encode(config), to: configFile)
        settings = config
        configuring = false
        status = ""
        return
      }
      stopWorker()
      board?.configuration.userContentController.removeScriptMessageHandler(forName: "work")
      board?.configuration.userContentController.removeScriptMessageHandler(forName: "membership")
      minimizeHost = config.mode == .host && (board == nil || settings.mode != .host)
      board = nil
      membershipFile = nil
      configuring = false
      settings = config
      let ready = try await connection.connect(config)
      try savePrivate(JSONEncoder().encode(config), to: configFile)
      let vault = connection.folder.appendingPathComponent(config.sessionName(ready.instance))
      membershipFile = vault
      var session = try? Data(contentsOf: vault)
      if session == nil && config.mode == .host {
        let key = try String(contentsOf: connection.ownerFile, encoding: .utf8).trimmingCharacters(
          in: .whitespacesAndNewlines)
        session = try JSONSerialization.data(
          withJSONObject: ["active": key, "entries": []] as [String: Any])
      }
      let webConfig = WKWebViewConfiguration()
      webConfig.websiteDataStore = .default()
      let scripts = webConfig.userContentController
      scripts.add(self, name: "membership")
      scripts.add(self, name: "work")
      if let session {
        let js = """
          if(location.origin === '\(config.local.absoluteString)' && !sessionStorage.getItem('dreamwork')){
              const bytes=Uint8Array.from(atob('\(session.base64EncodedString())'),c=>c.charCodeAt(0));
              const initial=JSON.parse(new TextDecoder().decode(bytes));
              if(initial.active){
                  sessionStorage.setItem('dreamwork',initial.active);
                  if(initial.current)sessionStorage.setItem('dreamwork.current',initial.current);
                  sessionStorage.setItem('dreamwork.projects',JSON.stringify(initial.entries));
              }
          }
          """
        scripts.addUserScript(
          WKUserScript(source: js, injectionTime: .atDocumentStart, forMainFrameOnly: true))
      }
      let web = WKWebView(frame: .zero, configuration: webConfig)
      web.navigationDelegate = self
      web.load(URLRequest(url: config.local))
      board = web
      status = ""
      offline = false
      reconnecting = false
    } catch {
      status = error.localizedDescription
      if restoring && config.mode == .client {
        retryAt = Date().addingTimeInterval(30)
        status += " Retrying automatically."
      }
    }
  }
  func restore() async {
    guard !busy, !stopping else { return }
    busy = true
    offline = true
    reconnecting = true
    defer { busy = false }
    do {
      let ready = try await connection.connect(settings)
      guard membershipFile?.lastPathComponent == settings.sessionName(ready.instance) else {
        connection.stop()
        board = nil
        reconnecting = false
        status = "The connected workspace changed. Confirm your connection to continue."
        return
      }
      offline = false
      reconnecting = false
    } catch { status = error.localizedDescription }
  }
  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    guard let url = action.request.url else { return decisionHandler(.cancel) }
    if url.scheme == settings.local.scheme, url.host == settings.local.host,
      url.port == settings.local.port,
      action.targetFrame?.isMainFrame == true
    {
      return decisionHandler(.allow)
    }
    if url.scheme == "https", url.host == "github.com", action.navigationType == .linkActivated {
      NSWorkspace.shared.open(url)
    }
    decisionHandler(.cancel)
  }
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    // The bootstrap key must never be replayed after a deliberate sign out.
    webView.configuration.userContentController.removeAllUserScripts()
  }
  func userContentController(
    _ controller: WKUserContentController, didReceive message: WKScriptMessage
  ) {
    let origin = message.frameInfo.securityOrigin
    guard message.webView === board, message.frameInfo.isMainFrame,
      origin.host == settings.local.host, origin.protocol == settings.local.scheme,
      settings.remote ? [0, 443].contains(origin.port) : origin.port == settings.local.port,
      let vault = membershipFile, JSONSerialization.isValidJSONObject(message.body)
    else { return }
    do {
      if message.name == "work" {
        if let body = message.body as? [String: String] { offer(body, vault: vault) }
        return
      }
      if let session = message.body as? [String: Any], session["active"] as? String == "" {
        stopWorker()
      }
      let bytes = try JSONSerialization.data(withJSONObject: message.body)
      try savePrivate(bytes, to: vault)
    } catch { status = "Could not save your workspace keys." }
  }
  func copy(_ string: String) {
    NSPasteboard.general.clearContents()
    NSPasteboard.general.setString(string, forType: .string)
  }
  func check() async {
    guard !updating, !stopping else { return }
    if pending != nil {
      await install()
      return
    }
    lastCheck = Date()
    updating = true
    defer { updating = false }
    updateStatus = "Checking GitHub Releases…"
    do {
      let app = Bundle.main.bundleURL
      pending = try await Task.detached {
        let updater = try Updates(app: app)
        return try updater.prepare(download: updater.fetch)
      }.value
      if pending != nil { await install() } else { updateStatus = "You’re up to date." }
    } catch { updateStatus = error.localizedDescription }
  }
  private var installing = false
  func install() async {
    guard let staged = pending, !workerActive, !stopping, !installing else { return }
    installing = true
    defer { installing = false }
    updateStatus = "Update ready. Waiting for open forms to close."
    guard !configuring, !busy, let board,
      (try? await board.evaluateJavaScript(
        "document.querySelector('dialog[open], #login') === null")) as? Bool == true
    else { return }
    do {
      let updater = try Updates(app: Bundle.main.bundleURL)
      stopping = true
      updateStatus = "Restarting…"
      try await connection.disconnect()
      try updater.exchange(with: staged)
      pending = nil
      let options = NSWorkspace.OpenConfiguration()
      options.createsNewApplicationInstance = true
      options.activates = false
      do {
        _ = try await NSWorkspace.shared.openApplication(
          at: updater.installed, configuration: options)
        try? FileManager.default.removeItem(at: staged.deletingLastPathComponent())
        NSApp.terminate(nil)
      } catch {
        try updater.exchange(with: staged)
        try? FileManager.default.removeItem(at: staged.deletingLastPathComponent())
        throw error
      }
    } catch {
      stopping = false
      reconnecting = true
      updateStatus = error.localizedDescription
    }
  }
}
