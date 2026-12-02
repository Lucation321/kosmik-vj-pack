// Renders the Lyrics visual's glyph atlas once (macOS only; the PNG is committed, Windows never runs this).
//   assets/lyrics/font.png  1024x896 RGBA, 16 x 14 cells of 64 px, character code (Latin-1) = 32 + row * 16 + column.
//   R = signed distance field (0.5 = edge, +-8 px), G = advance width in px (same over the whole cell), B = 0, A = 255.
//   Orbitron (weight 800) at 34 px, pen at x = 8, baseline 44 px under the cell top. Characters Orbitron lacks
//   are left blank, except Ø and ø, which are drawn as O / o with a stroke.
// Usage: swift tools/make_lyrics_font.swift   (run from the repo root)
import AppKit
import CoreText
import ImageIO
import UniformTypeIdentifiers

let W = 1024, H = 896, CELL = 64, SS = 4, SPREAD = 8.0
let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let descs = CTFontManagerCreateFontDescriptorsFromURL(root.appendingPathComponent("assets/fonts/Orbitron[wght].ttf") as CFURL) as! [CTFontDescriptor]
let vary = [kCTFontVariationAttribute: [NSNumber(value: 0x77676874): NSNumber(value: 800)]] as CFDictionary
let font = CTFontCreateWithFontDescriptor(CTFontDescriptorCreateCopyWithAttributes(descs[0], vary), CGFloat(34 * SS), nil)

func edt(_ f: [Double]) -> [Double] {  // 1D squared distance transform (Felzenszwalb)
    let n = f.count
    var d = [Double](repeating: 0, count: n), v = [Int](repeating: 0, count: n), z = [Double](repeating: 0, count: n + 1)
    var k = 0; z[0] = -1e20; z[1] = 1e20
    for q in 1..<n {
        func cross() -> Double { ((f[q] + Double(q * q)) - (f[v[k]] + Double(v[k] * v[k]))) / Double(2 * q - 2 * v[k]) }
        var s = cross()
        while s <= z[k] { k -= 1; s = cross() }
        k += 1; v[k] = q; z[k] = s; z[k + 1] = 1e20
    }
    k = 0
    for q in 0..<n { while z[k + 1] < Double(q) { k += 1 }; d[q] = Double((q - v[k]) * (q - v[k])) + f[v[k]] }
    return d
}
func edt2(_ inside: [Bool], _ n: Int) -> [Double] {
    var g = inside.map { $0 ? 0.0 : 1e12 }
    for x in 0..<n { let c = edt((0..<n).map { g[$0 * n + x] }); for y in 0..<n { g[y * n + x] = c[y] } }
    for y in 0..<n { let r = edt(Array(g[y * n..<(y + 1) * n])); for x in 0..<n { g[y * n + x] = r[x] } }
    return g
}

var out = [UInt8](repeating: 0, count: W * H * 4)
for i in 0..<(W * H) { out[i * 4 + 3] = 255 }
let n = CELL * SS
for code in 32...255 {
    var u: [UniChar] = [UniChar(code)], g = [CGGlyph](repeating: 0, count: 1)
    let slash = code == 0xD8 || code == 0xF8
    if slash { u = [code == 0xD8 ? 79 : 111] }
    if code >= 127 && code <= 160 || !CTFontGetGlyphsForCharacters(font, &u, &g, 1) { continue }
    var adv = CGSize.zero
    CTFontGetAdvancesForGlyphs(font, .horizontal, &g, &adv, 1)
    var px = [UInt8](repeating: 0, count: n * n)
    let ctx = CGContext(data: &px, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n,
                        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    ctx.setFillColor(gray: 1, alpha: 1)
    let pen = CGPoint(x: 8 * SS, y: n - 44 * SS)
    if code != 32, let p = CTFontCreatePathForGlyph(font, g[0], nil) {
        ctx.translateBy(x: pen.x, y: pen.y)
        ctx.addPath(p); ctx.fillPath()
        if slash {
            let b = p.boundingBox.insetBy(dx: CGFloat(SS), dy: CGFloat(-2 * SS))
            ctx.setStrokeColor(gray: 1, alpha: 1); ctx.setLineWidth(CGFloat(4 * SS))
            ctx.move(to: CGPoint(x: b.minX, y: b.minY)); ctx.addLine(to: CGPoint(x: b.maxX, y: b.maxY)); ctx.strokePath()
        }
    }
    let inn = px.map { $0 >= 128 }
    let dOut = edt2(inn, n), dIn = edt2(inn.map { !$0 }, n)
    let cx = (code % 16) * CELL, cy = (code / 16 - 2) * CELL
    let a = UInt8(min(255, (Double(adv.width) / Double(SS)).rounded()))
    for y in 0..<CELL { for x in 0..<CELL {
        let s = (y * SS + SS / 2) * n + x * SS + SS / 2
        let d = (dIn[s].squareRoot() - dOut[s].squareRoot()) / Double(SS)  // > 0 inside
        let i = ((cy + y) * W + cx + x) * 4
        out[i] = UInt8(max(0, min(255, (0.5 + min(d, 1e6) / (2 * SPREAD)) * 255)))
        out[i + 1] = a
    }}
}
let o = CGContext(data: &out, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                  space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
let dest = CGImageDestinationCreateWithURL(root.appendingPathComponent("assets/lyrics/font.png") as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, o.makeImage()!, nil)
CGImageDestinationFinalize(dest)
print("assets/lyrics/font.png \(W)x\(H)")
