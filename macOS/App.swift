import SwiftUI
import WebKit

struct WebBoard: NSViewRepresentable {
  let web: WKWebView
  func makeNSView(context: Context) -> WKWebView { web }
  func updateNSView(_ view: WKWebView, context: Context) {}
}

struct Setup: View {
  @ObservedObject var model: Workspace
  @State var values: Configuration
  @State var login: Bool
  @State private var advanced = false
  var body: some View {
    VStack(spacing: 18) {
      Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 76, height: 76)
        .accessibilityLabel("Dreamwork")
      Text(model.board == nil ? "Welcome to Dreamwork" : "Connection settings")
        .font(.system(size: 28, weight: .semibold, design: .serif))
      Picker("Mode", selection: $values.mode) {
        Text("Host on this Mac").tag(Configuration.Mode.host)
        Text("Connect to a host").tag(Configuration.Mode.client)
      }.pickerStyle(.segmented).labelsHidden()
      Group {
        if values.mode == .host {
          Text(
            "This Mac hosts your projects from the menu bar. Keep it awake while teammates are working."
          )
          if !model.connection.initialized {
            TextField("Your name", text: $values.name)
            TextField("First project", text: $values.project)
          } else {
            Label("Existing workspace saved on this Mac", systemImage: "checkmark.circle.fill")
          }
          TextField(
            "Public URL · optional",
            text: Binding(get: { values.publicURL ?? "" }, set: { values.publicURL = $0 }))
          Text("Using a tunnel? Enter its HTTPS address. Leave blank for local use.").font(.caption)
            .foregroundStyle(.secondary)
        } else {
          Text("Connect to your team’s server, then request access with your name.")
          TextField(
            values.sshMode == true || (values.sshMode == nil && model.settings.usesSSH)
              ? "SSH destination · user@host.local" : "dreamwork.example.com", text: $values.host)
        }
        DisclosureGroup("Advanced", isExpanded: $advanced) {
          if values.mode == .client {
            Toggle(
              "Use SSH forwarding",
              isOn: Binding(
                get: { values.sshMode ?? values.usesSSH },
                set: {
                  values.sshMode = $0
                  values.host = ""
                }))
            if values.usesSSH {
              LabeledContent("Host port") {
                TextField("8767", text: $values.remotePort).frame(width: 88)
              }
            }
            Text("For a local service or existing tunnel, leave the address empty.").font(.caption)
              .foregroundStyle(.secondary)
          }
          if !values.remote {
            LabeledContent("Local port") { TextField("8767", text: $values.port).frame(width: 88) }
          }
        }
        Divider()
        Toggle("Open at login", isOn: $login)
        Toggle("Automatically install signed updates from GitHub", isOn: $values.automatic)
      }.frame(maxWidth: .infinity, alignment: .leading)
      if !model.status.isEmpty {
        Text(model.status).foregroundStyle(.secondary).textSelection(.enabled)
      }
      if !model.loginNotice.isEmpty { Text(model.loginNotice).foregroundStyle(.secondary) }
      HStack {
        if model.board != nil {
          Button("Cancel") { model.configuring = false }.keyboardShortcut(.cancelAction)
        }
        Spacer()
        if model.busy { ProgressView().controlSize(.small) }
        Button(
          model.configuring ? "Save settings" : values.mode == .host ? "Start hosting" : "Connect"
        ) {
          Task {
            if values.sshMode == nil && model.settings.host != values.host {
              values.sshMode = false
            }
            values.normalize()
            await model.start(values)
            if model.board != nil && login != model.login { model.setLogin(login) }
          }
        }.buttonStyle(.borderedProminent).keyboardShortcut(.defaultAction)
      }
    }.onChange(of: values) { model.cancelRetry() }.tint(Color(red: 0.44, green: 0.29, blue: 0.84))
      .textFieldStyle(.roundedBorder)
      .controlSize(.large).disabled(model.busy).padding(36).frame(width: 515)
      .background(.regularMaterial, in: RoundedRectangle(cornerRadius: 24))
      .overlay(RoundedRectangle(cornerRadius: 24).stroke(.quaternary))
  }
}

struct Dashboard: View {
  @ObservedObject var model: Workspace
  var body: some View {
    Group {
      if let board = model.board {
        VStack(spacing: 0) {
          if model.offline { Text("Restoring connection…").padding(8) }
          if !model.workerMessage.isEmpty {
            HStack {
              Image(nsImage: NSApp.applicationIconImage).resizable().frame(width: 24, height: 24)
              Text(model.workerMessage).lineLimit(2)
              Spacer()
              Button("Show Runs") { NSWorkspace.shared.open(model.runsFolder) }
              if model.workerActive {
                Button("Stop") { model.stopWorker() }
              } else {
                Button("Dismiss") { model.workerMessage = "" }
              }
            }.padding(10)
          }
          WebBoard(web: board).id(ObjectIdentifier(board))
        }
      } else {
        ZStack {
          LinearGradient(
            colors: [
              Color.purple.opacity(0.18), Color.indigo.opacity(0.04), Color.orange.opacity(0.09),
            ], startPoint: .topLeading, endPoint: .bottomTrailing)
          Setup(model: model, values: model.settings, login: model.login).id(model.settings.mode)
        }
      }
    }.frame(minWidth: 760, minHeight: 640)
      .sheet(isPresented: $model.configuring) {
        Setup(model: model, values: model.settings, login: model.login)
      }
  }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  func applicationWillTerminate(_ notification: Notification) {
    Workspace.shared.shutdown()
  }
  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
}

@main
struct DreamworkApp: App {
  @NSApplicationDelegateAdaptor(AppDelegate.self) private var delegate
  @StateObject var model = Workspace.shared
  @Environment(\.openWindow) private var openWindow
  func bringForward() {
    NSApp.unhide(nil)
    openWindow(id: "workspace")
    NSApp.activate(ignoringOtherApps: true)
  }
  var body: some Scene {
    Window("Dreamwork", id: "workspace") {
      Dashboard(model: model)
        .onChange(of: model.board != nil, initial: true) { _, ready in
          let hosting = ready && model.settings.mode == .host
          NSApp.setActivationPolicy(hosting ? .accessory : .regular)
          if hosting && model.minimizeHost {
            model.minimizeHost = false
            NSApp.hide(nil)
          }
        }
    }.defaultSize(width: 1230, height: 820)
      .commands {
        CommandGroup(replacing: .appSettings) {
          Button("Connection Settings…") {
            bringForward()
            model.configuring = model.board != nil
          }.keyboardShortcut(",")
          Button("Check for Updates…") { Task { await model.check() } }
        }
      }
    MenuBarExtra(isInserted: .constant(model.settings.mode == .host)) {
      Text("Dreamwork " + model.version)
      if model.board != nil {
        Text(
          model.settings.mode == .host
            ? "Hosting on port " + model.settings.port : "Client on port " + model.settings.port)
      }
      if model.requestCount > 0 {
        Button("Review requests (\(model.requestCount))") { bringForward() }
      }
      Button("Open Dreamwork") { bringForward() }
      if model.workerActive { Button("Stop accepting work") { model.stopWorker() } }
      Button("Connection Settings…") {
        bringForward()
        model.configuring = model.board != nil
      }
      if let url = model.connection.endpoint {
        Button("Copy MCP URL") {
          let base = URL(string: model.settings.published) ?? url
          model.copy(base.appendingPathComponent("mcp").absoluteString)
        }
        if model.settings.mode == .host {
          if !model.settings.published.isEmpty {
            Button("Copy team URL") { model.copy(model.settings.published) }
          }
          Button("Copy SSH destination") {
            model.copy(NSUserName() + "@" + ProcessInfo.processInfo.hostName)
          }
          Button("Copy first owner key") {
            if let text = try? String(contentsOf: model.connection.ownerFile, encoding: .utf8) {
              model.copy(text.trimmingCharacters(in: .whitespacesAndNewlines))
            }
          }
        }
      }
      Toggle("Open at Login", isOn: Binding(get: { model.login }, set: model.setLogin))
      if !model.loginNotice.isEmpty { Text(model.loginNotice) }
      Divider()
      Button("Check for Updates…") { Task { await model.check() } }.disabled(model.updating)
      if !model.updateStatus.isEmpty { Text(model.updateStatus) }
      Divider()
      Button("Quit Dreamwork") { NSApp.terminate(nil) }.keyboardShortcut("q")
    } label: {
      Image(nsImage: Self.menuIcon).accessibilityLabel("Dreamwork")
      if model.requestCount > 0 { Text(String(model.requestCount)) }
    }
  }
  private static let menuIcon: NSImage = {
    let image = NSImage(contentsOf: Bundle.main.url(forResource: "Menu", withExtension: "svg")!)!
    image.size = NSSize(width: 21, height: 21)
    image.isTemplate = true
    return image
  }()

}
