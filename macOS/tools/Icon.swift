import AppKit

let logo = NSImage(contentsOfFile: "dreamwork/static/mark.svg")!
let bitmap = NSBitmapImageRep(
  bitmapDataPlanes: nil, pixelsWide: 1024, pixelsHigh: 1024, bitsPerSample: 8, samplesPerPixel: 4,
  hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
logo.draw(in: NSRect(x: 64, y: 64, width: 896, height: 896))
NSGraphicsContext.current = nil
try bitmap.representation(using: .png, properties: [:])!.write(
  to: URL(fileURLWithPath: "build/logo.png"))
