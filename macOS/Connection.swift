import Foundation

struct Failure: LocalizedError {
  let errorDescription: String?
  init(_ text: String) { errorDescription = text }
}

struct Configuration: Codable, Equatable {
  enum Mode: String, Codable { case host, client }
  var mode: Mode = .host
  var name = ""
  var project = ""
  var host = ""
  var port = "8767"
  var remotePort = "8767"
  var automatic = true

  var local: URL { URL(string: "http://127.0.0.1:\(Int(port) ?? 0)")! }
  var usesSSH: Bool { mode == .client && !host.isEmpty }
  func validate() throws {
    for value in usesSSH ? [port, remotePort] : [port] {
      guard let number = Int(value), (1024...65535).contains(number), String(number) == value else {
        throw Failure("Choose a port between 1024 and 65535.")
      }
    }
    if usesSSH
      && host.wholeMatch(of: /([a-zA-Z0-9_][a-zA-Z0-9_.-]*@)?[a-zA-Z0-9][a-zA-Z0-9.-]*/) == nil
    {
      throw Failure("Use an SSH alias or user@host.local.")
    }
  }
}

struct Ready: Decodable {
  let service: String
  let instance: String
  let launch: String
  let build: String
}

func savePrivate(_ bytes: Data, to file: URL) throws {
  try bytes.write(to: file, options: .atomic)
  try FileManager.default.setAttributes([.posixPermissions: 0o600], ofItemAtPath: file.path)
}

@MainActor
final class Connection {
  let folder: URL
  let service: URL
  private var child: Process?
  private(set) var endpoint: URL?
  var ownerFile: URL { folder.appendingPathComponent("owner.key") }
  var initialized: Bool { FileManager.default.fileExists(atPath: ownerFile.path) }

  init(folder: URL, service: URL) {
    self.folder = folder
    self.service = service
  }

  func stop() {
    if let child, child.isRunning { child.terminate() }
    endpoint = nil
  }

  func disconnect() async throws {
    stop()
    // A host with open SSE clients can take a few seconds to release the port.
    for _ in 0..<100 {
      if child?.isRunning != true {
        child = nil
        return
      }
      try await Task.sleep(for: .milliseconds(60))
    }
    throw Failure("Dreamwork is still shutting down. Please try again.")
  }

  private func spawn(_ executable: URL, _ args: [String], launch: String) throws -> Process {
    let process = Process()
    process.executableURL = executable
    process.arguments = args
    process.standardInput = FileHandle.nullDevice
    let log = folder.appendingPathComponent("service.log")
    if !FileManager.default.fileExists(atPath: log.path) {
      try savePrivate(Data(), to: log)
    }
    let output = try FileHandle(forWritingTo: log)
    try output.seekToEnd()
    process.standardError = output
    process.standardOutput = output
    var env = ProcessInfo.processInfo.environment
    env["DREAMWORK_LAUNCH"] = launch
    env["DREAMWORK_BUILD"] = Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "dev"
    process.environment = env
    try process.run()
    child = process
    return process
  }

  func connect(_ config: Configuration) async throws -> Ready {
    try config.validate()
    try await disconnect()
    try FileManager.default.createDirectory(
      at: folder, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
    let launch = UUID().uuidString
    let db = folder.appendingPathComponent("workspace.sqlite3")
    let base = ["--db", db.path]
    if config.mode == .host {
      if !initialized {
        guard !config.name.isEmpty, !config.project.isEmpty else {
          throw Failure("Enter your name and first project.")
        }
        let setup = try spawn(
          service, base + ["init", config.project, config.name, "--key-file", ownerFile.path],
          launch: launch)
        while setup.isRunning { try await Task.sleep(for: .milliseconds(120)) }
        guard setup.terminationStatus == 0 else {
          throw Failure("Could not create your first project. Check the names and the service log.")
        }
      }
      _ = try spawn(service, base + ["serve", "--port", config.port], launch: launch)
    } else if config.usesSSH {
      let forwarding = "127.0.0.1:\(config.port):127.0.0.1:\(config.remotePort)"
      _ = try spawn(
        URL(fileURLWithPath: "/usr/bin/ssh"),
        [
          "-NT", "-o", "BatchMode=yes", "-o", "StrictHostKeyChecking=yes", "-o", "ConnectTimeout=8",
          "-o", "ServerAliveInterval=15", "-o", "ServerAliveCountMax=3", "-o",
          "ExitOnForwardFailure=yes", "-L", forwarding, config.host,
        ], launch: launch)
    }
    var request = URLRequest(url: config.local.appendingPathComponent("ready"))
    request.timeoutInterval = 1
    request.cachePolicy = .reloadIgnoringLocalCacheData
    for _ in 0..<80 {
      try await Task.sleep(for: .milliseconds(180))
      if child?.isRunning == false { break }
      guard let (bytes, response) = try? await URLSession.shared.data(for: request),
        response.url == request.url, let ready = try? JSONDecoder().decode(Ready.self, from: bytes),
        ready.service == "dreamwork", ready.instance.wholeMatch(of: /[a-f0-9]{32}/) != nil
      else { continue }
      if config.mode == .host && ready.launch != launch { break }
      endpoint = config.local
      return ready
    }
    stop()
    throw Failure(
      config.mode == .host
        ? "The host could not start. Check whether the port is already in use."
        : "Cannot reach Dreamwork. Check the host, ports and your trusted SSH key. Test ssh in Terminal first."
    )
  }

  var alive: Bool { child?.isRunning ?? true }
}
