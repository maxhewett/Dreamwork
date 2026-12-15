import AppKit
import WebKit

@main struct Capture {
  @MainActor static func main() async throws {
    _ = NSApplication.shared
    let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
    let args = CommandLine.arguments
    let site = root.appendingPathComponent("site/assets")
    let mode = args[1]
    let viewport = NSRect(
      x: 0, y: 0, width: mode == "poster" ? 1600 : mode == "phone" ? 390 : 1360,
      height: mode == "poster" ? 976 : mode == "phone" ? 844 : 976)
    let config = WKWebViewConfiguration()
    config.websiteDataStore = .nonPersistent()
    let web = WKWebView(frame: viewport, configuration: config)
    let window = NSWindow(
      contentRect: viewport, styleMask: .borderless, backing: .buffered, defer: false)
    window.contentView = web
    func js(_ code: String) async throws {
      _ = try await web.evaluateJavaScript(code + "; void 0")
    }
    func awaitPage(_ expression: String) async throws {
      for _ in 0..<100 {
        try await Task.sleep(for: .milliseconds(100))
        if (try? await web.evaluateJavaScript(expression)) as? Bool == true { return }
      }
      throw NSError(domain: expression, code: 1)
    }
    func shot(_ name: String, _ selector: String = "", height: CGFloat? = nil) async throws {
      try await Task.sleep(for: .milliseconds(390))
      let snap = WKSnapshotConfiguration()
      var rect = viewport
      if !selector.isEmpty {
        let box =
          try await web.evaluateJavaScript(
            """
            (()=>{const r=document.querySelector('\(selector)').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()
            """) as! [Double]
        rect = NSRect(x: box[0], y: box[1], width: box[2], height: box[3]).integral
      }
      if let height { rect.size.height = height }
      snap.rect = rect
      snap.snapshotWidth = NSNumber(value: rect.width * 2 / (window.backingScaleFactor))
      let img = try await web.takeSnapshot(configuration: snap)
      let rep = NSBitmapImageRep(data: img.tiffRepresentation!)!
      let out = name.hasPrefix("verify") ? root.appendingPathComponent("build") : site
      try rep.representation(using: .png, properties: [:])!.write(
        to: out.appendingPathComponent(name + ".png"))
      print(name, rep.pixelsWide, rep.pixelsHigh)
    }
    if mode != "app" {
      let file = mode == "poster" ? "marketing/poster.html" : "site/index.html"
      web.loadFileURL(root.appendingPathComponent(file), allowingReadAccessTo: root)
      try await awaitPage(
        "document.readyState==='complete' && document.images.length>0 && Array.from(document.images).every(i=>i.complete && i.naturalWidth>0)"
      )
      try await js("document.querySelectorAll('img').forEach(i=>i.loading='eager')")
      try await shot(mode == "poster" ? "features" : "verify-" + mode)
      print(
        try await web.evaluateJavaScript(
          "JSON.stringify({width:innerWidth,content:document.body.scrollWidth,overflow:[...document.querySelectorAll('h1,h2,h3,p,.prompt')].filter(i=>i.scrollWidth>i.clientWidth+1).map(i=>i.textContent)})"
        )!)
      return
    }
    let key = try String(contentsOfFile: args[3], encoding: .utf8).trimmingCharacters(
      in: .whitespacesAndNewlines)
    config.userContentController.addUserScript(
      WKUserScript(
        source:
          "sessionStorage.setItem('dreamwork','\(key)');localStorage.setItem('dreamwork.appearance','Light');localStorage.setItem('dreamwork.motion','off')",
        injectionTime: .atDocumentStart, forMainFrameOnly: true))
    web.load(URLRequest(url: URL(string: args[2])!))
    try await awaitPage(
      "document.querySelector('#live')?.textContent==='Live' && !!document.querySelector('.macList .machineRow')"
    )
    try await shot("board")
    try await shot("available", ".macList")
    try await shot("task", "#cards article", height: 252)
    try await js("document.querySelector('[data-action=sendTask]').click()")
    try await js(
      """
      document.querySelector('dialog input[name=title]').value='Test the reconnect timer';
      document.querySelector('dialog textarea[name=summary]').value='Cover a dropped connection and a successful retry.';
      const plan=document.querySelector('dialog textarea[name=paths]');
      plan.value='Gateway/RetryPolicy.swift';plan.dispatchEvent(new Event('input'))
      """)
    try await shot("send", "dialog")
    try await shot("overlap", "#preview")
    try await js(
      "document.querySelector('dialog').close();document.querySelector('[data-action=detail][data-id=\"2\"]').click()"
    )
    try await shot("handoff", "dialog")
    try await js(
      "document.querySelector('dialog').close(); document.querySelector('.switchProject').click()")
    try await awaitPage("document.querySelectorAll('.projectOption').length>=2")
    try await shot("projects", "dialog")
    try await js(
      "document.querySelector('dialog').close();document.querySelector('#appearance').value='Dark';document.querySelector('#appearance').dispatchEvent(new Event('change'))"
    )
    try await shot("night")
    try await shot("night-task", "#cards article", height: 252)
  }
}
