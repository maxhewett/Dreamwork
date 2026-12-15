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
  var body: some View {
    VStack(spacing: 18) {
      Image(systemName: "cloud.fill").font(.system(size: 44)).foregroundStyle(.purple.gradient)
      Text(model.board == nil ? "Welcome to Dreamwork" : "Connection settings")
        .font(.system(size: 28, weight: .semibold, design: .serif))
      Picker("Mode", selection: $values.mode) {
        Text("Host on this Mac").tag(Configuration.Mode.host)
        Text("Connect to a host").tag(Configuration.Mode.client)
      }.pickerStyle(.segmented).labelsHidden()
      Group {
        if values.mode == .host {
          Text("This Mac stores the shared projects. Keep it awake while teammates are working.")
          if !model.connection.initialized {
            TextField("Your name", text: $values.name)
            TextField("First project", text: $values.project)
          } else {
            Label("Existing workspace saved on this Mac", systemImage: "checkmark.circle.fill")
          }
        } else {
          Text(
            "Enter a trusted SSH destination or leave it blank to use a local server or existing tunnel. Sign in with your invitation next."
          )
          TextField("SSH destination  ·  user@host.local", text: $values.host)
          if values.usesSSH {
            LabeledContent("Host port") {
              TextField("8767", text: $values.remotePort).frame(width: 88)
            }
          }
        }
        LabeledContent("Local port") { TextField("8767", text: $values.port).frame(width: 88) }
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
    openWindow(id: "workspace")
    NSApp.activate(ignoringOtherApps: true)
  }
  var body: some Scene {
    Window("Dreamwork", id: "workspace") {
      Dashboard(model: model)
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
    MenuBarExtra("Dreamwork", systemImage: "cloud.fill") {
      Text("Dreamwork " + model.version)
      if model.board != nil {
        Text(
          model.settings.mode == .host
            ? "Hosting on port " + model.settings.port : "Client on port " + model.settings.port)
      }
      Button("Open Dreamwork") { bringForward() }
      Button("Connection Settings…") {
        bringForward()
        model.configuring = model.board != nil
      }
      if let url = model.connection.endpoint {
        Button("Copy MCP URL") { model.copy(url.appendingPathComponent("mcp").absoluteString) }
        if model.settings.mode == .host {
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
    }
  }
}
