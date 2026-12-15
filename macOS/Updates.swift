import CryptoKit
import Darwin
import Foundation

struct Release: Codable {
  let build: Int
  let version, arch, sha256: String
}

struct SignedRelease: Codable {
  let payload, signature: Data
  func verify(publicKey: Data) throws -> Release {
    let verifier = try Curve25519.Signing.PublicKey(rawRepresentation: publicKey)
    guard verifier.isValidSignature(signature, for: payload) else {
      throw Failure("Invalid update signature.")
    }
    return try JSONDecoder().decode(Release.self, from: payload)
  }
}

struct Updates: Sendable {
  static let repo = "maxhewett/Dreamwork"
  #if arch(arm64)
    static let arch = "arm64"
  #else
    static let arch = "x86_64"
  #endif
  let installed: URL
  let build: Int
  let publicKey: Data
  var fm: FileManager { FileManager.default }

  init(app: URL) throws {
    installed = app
    let raw = try Data(contentsOf: app.appendingPathComponent("Contents/Resources/Update.pub"))
    guard let key = Data(base64Encoded: raw), let info = Self.info(app),
      let n = info["CFBundleVersion"] as? String, let value = Int(n)
    else {
      throw Failure("Could not read update settings.")
    }
    publicKey = key
    build = value
  }
  static func info(_ url: URL) -> [String: Any]? {
    guard let bytes = try? Data(contentsOf: url.appendingPathComponent("Contents/Info.plist"))
    else { return nil }
    return try? PropertyListSerialization.propertyList(from: bytes, format: nil) as? [String: Any]
  }

  private func run(_ tool: String, _ args: [String]) throws {
    let p = Process()
    p.executableURL = URL(fileURLWithPath: tool)
    p.arguments = args
    p.standardInput = FileHandle.nullDevice
    p.standardOutput = FileHandle.nullDevice
    p.standardError = FileHandle.nullDevice
    var env = ProcessInfo.processInfo.environment
    env["GH_PROMPT_DISABLED"] = "1"
    p.environment = env
    try p.run()
    p.waitUntilExit()
    if p.terminationStatus != 0 {
      throw Failure("Could not finish \(p.executableURL!.lastPathComponent).")
    }
  }

  func fetch(_ file: URL) throws {
    let asset = file.lastPathComponent
    for gh in ["/opt/homebrew/bin/gh", "/usr/local/bin/gh"] where fm.isExecutableFile(atPath: gh) {
      if (try? run(
        gh,
        [
          "release", "download", "--repo", Self.repo, "--pattern", asset, "--dir",
          file.deletingLastPathComponent().path,
        ])) != nil
      {
        return
      }
    }
    do {
      try run(
        "/usr/bin/curl",
        [
          "-q", "--fail", "--silent", "--location", "--max-time", "120", "--proto", "=https",
          "--proto-redir", "=https", "-o", file.path,
          "https://github.com/\(Self.repo)/releases/latest/download/\(asset)",
        ])
    } catch {
      throw Failure(
        "No accessible release. For a private repository, sign in once with gh auth login.")
    }
  }

  func prepare(download: (URL) throws -> Void) throws -> URL? {
    let tmp = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    try fm.createDirectory(
      at: tmp, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    defer { try? fm.removeItem(at: tmp) }
    let stem = tmp.appendingPathComponent("Dreamwork-" + Self.arch)
    let manifest = stem.appendingPathExtension("json")
    try download(manifest)
    let signed = try JSONDecoder().decode(SignedRelease.self, from: Data(contentsOf: manifest))
    let release = try signed.verify(publicKey: publicKey)
    guard release.arch == Self.arch else {
      throw Failure("This release is for a different Mac architecture.")
    }
    guard release.build > build else { return nil }
    let zip = stem.appendingPathExtension("zip")
    try download(zip)
    let digest = SHA256.hash(data: try Data(contentsOf: zip)).map { String(format: "%02x", $0) }
      .joined()
    guard digest == release.sha256 else {
      throw Failure("Update does not match the signed release.")
    }
    // Extract beside the original for an atomic, same-volume exchange.
    let stage = installed.deletingLastPathComponent().appendingPathComponent(
      ".dreamwork-" + UUID().uuidString)
    try fm.createDirectory(
      at: stage, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
    do {
      try run("/usr/bin/ditto", ["-x", "-k", zip.path, stage.path])
      let app = stage.appendingPathComponent("Dreamwork.app")
      let info = Self.info(app)
      guard info?["CFBundleIdentifier"] as? String == "dev.dreamwork.mac",
        info?["CFBundleVersion"] as? String == String(release.build),
        try Updates(app: app).publicKey == publicKey
      else { throw Failure("Incompatible update.") }
      try run("/usr/bin/codesign", ["--verify", "--deep", "--strict", app.path])
      try run(app.appendingPathComponent("Contents/MacOS/dreamwork-service").path, ["--help"])
      return app
    } catch {
      try? fm.removeItem(at: stage)
      throw error
    }
  }

  func exchange(with staged: URL) throws {
    guard renamex_np(installed.path, staged.path, UInt32(RENAME_SWAP)) == 0 else {
      throw Failure("This copy isn’t writable. Move Dreamwork to a user-owned Applications folder.")
    }
  }
}
