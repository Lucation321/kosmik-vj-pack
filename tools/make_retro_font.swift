// Renders the Retro theme's packed font texture once (macOS only; the PNG is committed, Windows never runs this).
// In TouchDesigner a Text TOP drew the glyph atlas live and a GLSL TOP (rg_font.frag) packed it with the strings.
//   assets/retro/font.png  512x336 RGBA, top 256 rows = glyph atlas (16 x 8 cells of 32 px, ASCII code = row * 16 +
//   column, Press Start 2P with 8x8 font pixels of 4 px), the 80 rows under it = assets/retro/strings.png (64 wide,
//   red = ASCII code, column 63 = length), the same layout rg_common.glsl reads.
// Usage: swift tools/make_retro_font.swift   (run from the repo root)
import AppKit
import CoreText
import ImageIO
import UniformTypeIdentifiers

let W = 512, H = 336
let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let url = root.appendingPathComponent("assets/fonts/PressStart2P-Regular.ttf") as CFURL
let descs = CTFontManagerCreateFontDescriptorsFromURL(url) as! [CTFontDescriptor]
let font = CTFontCreateWithFontDescriptor(descs[0], 32, nil)

// glyphs: white on black, gray plane, memory row 0 = top
var gray = [UInt8](repeating: 0, count: W * 256)
let ctx = CGContext(data: &gray, width: W, height: 256, bitsPerComponent: 8, bytesPerRow: W,
                    space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
ctx.setShouldAntialias(false)
ctx.setFillColor(gray: 1, alpha: 1)
let baseline = CGFloat(CommandLine.arguments.count > 1 ? Double(CommandLine.arguments[1])! : 32.0)
for code in 33...126 {
    let col = code % 16, row = code / 16
    let attr = [kCTFontAttributeName: font, kCTForegroundColorFromContextAttributeName: true] as [CFString: Any]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: String(UnicodeScalar(UInt8(code))),
                                                                   attributes: attr as [NSAttributedString.Key: Any]))
    // drawing origin is bottom-left: cell top = 256 - row*32
    ctx.textPosition = CGPoint(x: CGFloat(col * 32), y: CGFloat(256 - row * 32) - baseline)
    CTLineDraw(line, ctx)
}

// strings.png (top-down rows) under the atlas
let src = CGImageSourceCreateWithURL(root.appendingPathComponent("assets/retro/strings.png") as CFURL, nil)!
let simg = CGImageSourceCreateImageAtIndex(src, 0, nil)!
let sw = simg.width, sh = simg.height
var srgba = [UInt8](repeating: 0, count: sw * sh * 4)
let sctx = CGContext(data: &srgba, width: sw, height: sh, bitsPerComponent: 8, bytesPerRow: sw * 4,
                     space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
sctx.draw(simg, in: CGRect(x: 0, y: 0, width: sw, height: sh))
precondition(sw == 64 && sh <= 80, "strings.png must be 64 wide and at most 80 rows")

var out = [UInt8](repeating: 0, count: W * H * 4)
for y in 0..<256 { for x in 0..<W {
    let v: UInt8 = gray[y * W + x] >= 128 ? 255 : 0
    let i = (y * W + x) * 4; out[i] = v; out[i + 1] = v; out[i + 2] = v; out[i + 3] = 255
}}
for y in 0..<sh { for x in 0..<sw {
    let i = ((256 + y) * W + x) * 4, j = (y * sw + x) * 4
    out[i] = srgba[j]; out[i + 1] = srgba[j]; out[i + 2] = srgba[j]; out[i + 3] = 255
}}
for y in 256..<H { for x in 0..<W { out[(y * W + x) * 4 + 3] = 255 } }
let octx = CGContext(data: &out, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                     space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let dest = CGImageDestinationCreateWithURL(root.appendingPathComponent("assets/retro/font.png") as CFURL,
                                           UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, octx.makeImage()!, nil)
CGImageDestinationFinalize(dest)
print("assets/retro/font.png \(W)x\(H)")
