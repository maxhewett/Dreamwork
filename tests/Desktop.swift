import AppKit
import WebKit

@main struct DesktopTest {
  @MainActor static func main() async throws {
    let root = URL(fileURLWithPath: CommandLine.arguments[1])
    let app = root.appendingPathComponent("installed/Dreamwork.app")
    let launch = app.appendingPathComponent("Contents/MacOS/dreamwork-service")
    let host = Connection(folder: root.appendingPathComponent("host"), service: launch)
    let client = Connection(folder: root.appendingPathComponent("client"), service: launch)
    defer {
      host.stop()
      client.stop()
    }
    _ = NSApplication.shared
    var config = Configuration()
    config.automatic = false
    config.port = CommandLine.arguments[2]
    config.publicURL = "https://dreamwork.maxhewett.com"
    var https = config
    https.mode = .client
    https.sshMode = false
    https.host = "dreamwork.maxhewett.com/"
    https.normalize()
    try https.validate()
    guard https.local.absoluteString == config.published, !https.usesSSH,
      https.sessionName("abc") != config.sessionName("abc")
    else { throw Failure("Invalid HTTPS connection") }
    config.name = "Max"
    config.project = "SwiftBot"
    let ready = try await host.connect(config)
    var local = config
    local.mode = .client
    let remote = try await client.connect(local)
    guard ready.instance == remote.instance, !client.initialized else {
      throw Failure("Client connected to a different database")
    }
    let token = try String(contentsOf: host.ownerFile, encoding: .utf8).trimmingCharacters(
      in: .whitespacesAndNewlines)
    func post(_ resource: String, _ body: [String: Any], _ key: String) async throws -> [String:
      Any]
    {
      var request = URLRequest(url: config.local.appendingPathComponent("api/v1/" + resource))
      request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
      request.httpMethod = "POST"
      request.httpBody = try JSONSerialization.data(withJSONObject: body)
      let (data, r) = try await URLSession.shared.data(for: request)
      guard (r as? HTTPURLResponse)?.statusCode == 200 else {
        throw Failure("Request failed: " + resource)
      }
      return try JSONSerialization.jsonObject(with: data) as! [String: Any]
    }
    let sam = try await post("members", ["name": "Sam"], token)["key"] as! String
    _ = try await post("claims", ["title": "Test desktop"], token)
    _ = try await post("handoffs", ["task_id": 1, "summary": "Ready to resume"], token)
    try await host.disconnect()
    let restarted = try await host.connect(config)
    guard restarted.instance == remote.instance else { throw Failure("Lost database") }
    let task = try await post("claims", ["task_id": 1], sam)["task"] as! [String: Any]
    guard task["summary"] as? String == "Ready to resume" else { throw Failure("Lost handoff") }
    try await host.disconnect()
    client.stop()
    print("PASS host + client, invite, handoff, restart and claim")
    let updater = try Updates(app: app)
    func download(_ url: URL) throws {
      try FileManager.default.copyItem(
        at: root.appendingPathComponent(url.lastPathComponent), to: url)
    }
    for ext in ["json", "zip"] {
      do {
        _ = try updater.prepare { url in
          try download(url)
          if url.pathExtension == ext {
            if ext == "zip" {
              try Data("invalid".utf8).write(to: url)
            } else {
              let signed = try JSONDecoder().decode(SignedRelease.self, from: Data(contentsOf: url))
              let altered = SignedRelease(
                payload: signed.payload + Data([32]), signature: signed.signature)
              try JSONEncoder().encode(altered).write(to: url)
            }
          }
        }
        fatalError("Accepted tampered update")
      } catch let error as Failure {
        guard
          error.localizedDescription.contains("signature")
            || error.localizedDescription.contains("match")
        else { throw error }
        print("PASS rejected altered", ext)
      }
    }
    guard let staged = try updater.prepare(download: download) else {
      throw Failure("Expected update")
    }
    try updater.exchange(with: staged)
    let next = try Updates(app: app)
    guard next.build > updater.build, try next.prepare(download: download) == nil else {
      throw Failure("Version check failed")
    }
    let after = try await host.connect(config)
    guard after.instance == ready.instance else { throw Failure("Workspace lost on upgrade") }
    try await host.disconnect()
    try updater.exchange(with: staged)
    guard try Updates(app: app).build == updater.build else { throw Failure("Rollback failed") }
    print("PASS signed update, same-version rejection, database retention and rollback")
    try savePrivate(
      JSONEncoder().encode(config), to: host.folder.appendingPathComponent("connection.json"))
    try await testBoard(host)
  }

  @MainActor static func testBoard(_ host: Connection) async throws {
    func waitFor(_ web: WKWebView, _ condition: String) async throws {
      for _ in 0..<150 {
        if (try? await web.evaluateJavaScript(condition)) as? Bool == true { return }
        try await Task.sleep(for: .milliseconds(100))
      }
      throw Failure("WebKit did not reach expected state: " + condition)
    }
    let workspace = Workspace(connection: host)
    defer { workspace.shutdown() }
    for _ in 0..<150 {
      if workspace.board != nil { break }
      try await Task.sleep(for: .milliseconds(100))
    }
    guard let web = workspace.board else { throw Failure("No board: " + workspace.status) }
    try await waitFor(web, "document.querySelector('#live')?.textContent === 'Live'")
    try await waitFor(web, "document.title.includes('SwiftBot')")
    let guest = WKWebView(frame: .zero)
    guest.load(URLRequest(url: workspace.settings.local))
    try await waitFor(guest, "!!document.querySelector('#login [name=name]')")
    for action in ["deny", "allow"] {
      _ = try await guest.evaluateJavaScript(
        """
        document.querySelector('#login [name=name]').value='Taylor';
        document.querySelector('#login').requestSubmit();
        """)
      try await waitFor(guest, "!!document.querySelector('.pairCode')")
      try await waitFor(web, "!!document.querySelector('[data-action=allow]')")
      let a =
        try await guest.evaluateJavaScript("document.querySelector('.pairCode').textContent")
        as? String
      let b =
        try await web.evaluateJavaScript("document.querySelector('.match').textContent") as? String
      guard a == b && a?.count == 6 else { throw Failure("Pair codes differ") }
      _ = try await web.evaluateJavaScript(
        "document.querySelector('[data-action=\(action)]').click()")
      if action == "deny" {
        try await waitFor(
          guest, "document.querySelector('.error')?.textContent.includes('declined')")
      }
    }
    try await waitFor(guest, "document.title.includes('SwiftBot')")
    _ = try await web.evaluateJavaScript(
      """
      document.querySelector('#appearance').click();
      document.querySelectorAll('.choices [role=option]')[2].click();
      document.querySelector('#filter').click();
      document.querySelectorAll('.choices [role=option]')[1].click();
      """)
    try await waitFor(
      web,
      "document.querySelector('#filter').value==='mine' && document.documentElement.classList.contains('dark')"
    )
    _ = try await web.evaluateJavaScript("document.querySelector('[data-action=connect]').click()")
    try await waitFor(
      web,
      "document.querySelector('#secret')?.textContent.includes('pair-agent') && !document.querySelector('#secret').textContent.includes('dw_')"
    )
    _ = try await web.evaluateJavaScript(
      "document.querySelector('dialog').close();document.querySelector('.switchProject').click()")
    try await waitFor(web, "!!document.querySelector('[data-action=createProject]')")
    _ = try await web.evaluateJavaScript(
      """
      document.querySelector('[data-action=createProject]').click();
      const repoField=document.querySelector('dialog [name=repository]');
      repoField.value='https://github.com/example/Companion.git';
      repoField.dispatchEvent(new Event('input'));
      document.querySelector('dialog form').requestSubmit();
      """)
    try await waitFor(
      web,
      "document.title.includes('Companion') && !document.body.innerText.includes('Test desktop')")
    _ = try await guest.evaluateJavaScript("document.querySelector('.switchProject').click()")
    try await waitFor(
      guest,
      "document.querySelector('.projectOption:not(.current)')?.textContent.includes('Companion')")
    _ = try await guest.evaluateJavaScript(
      "document.querySelector('.projectOption:not(.current)').click()")
    try await waitFor(
      guest,
      "document.title.includes('Companion') && !document.body.innerText.includes('Test desktop')")
    print(
      "PASS two WebKit clients, deny, approve, custom dropdowns, prompt and automatic repository discovery"
    )
    guest.stopLoading()
    try await Task.sleep(for: .milliseconds(200))
    workspace.shutdown()
    web.stopLoading()
    try await host.disconnect()

    let restored = Workspace(connection: host)
    defer { restored.shutdown() }
    for _ in 0..<150 {
      if restored.board != nil { break }
      try await Task.sleep(for: .milliseconds(100))
    }
    guard let next = restored.board else { throw Failure("No board on restart") }
    try await waitFor(
      next,
      "document.title.includes('Companion') && document.documentElement.classList.contains('dark')")
    _ = try await next.evaluateJavaScript(
      """
      document.querySelector('.switchProject').click();
      """)
    try await waitFor(next, "!!document.querySelector('.projectOption:not(.current)')")
    _ = try await next.evaluateJavaScript(
      """
      document.querySelector('.projectOption:not(.current)').click();
      """)
    try await waitFor(
      next,
      "document.title.includes('SwiftBot') && document.body.innerText.includes('Test desktop')")
    _ = try await next.evaluateJavaScript(
      """
      document.querySelector('[data-action=profile]').click();
      document.querySelector('[data-action=signout]').click();
      """)
    try await waitFor(
      next,
      "!!document.querySelector('#login') && !sessionStorage.getItem('dreamwork') && sessionStorage.getItem('dreamwork.projects') === '[]'"
    )
    print(
      "PASS WebKit sign-in, live stream, dark mode, new project, persisted keys, restart, switch back and sign-out"
    )
  }
}
