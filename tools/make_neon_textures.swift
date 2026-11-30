// Renders the Cyber "Neon" sign textures once (macOS only; the PNGs are committed, Windows never runs this).
// In TouchDesigner two Text TOPs drew them live; here they are pictures, one per scene:
//   assets/cyber/neon_text_<scene>.png  1280x720: R = the sign (scene 0: the neon logo), G = the sub line, A = 1
//   assets/cyber/neon_glow_<scene>.png   640x360: the same, blurred (the glow)
// Usage: swift tools/make_neon_textures.swift   (run from the repo root)
import AppKit
import CoreImage
import CoreText
import ImageIO
import UniformTypeIdentifiers

let W = 1280, H = 720
let signs = ["", "NO SIGNAL", "AFTER HOURS"]
let subs = ["OPEN ALL NIGHT", "CHANNEL 07", "LEVEL 88  //  DANCE"]
let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)

func font(_ file: String, _ size: CGFloat) -> CTFont {
    let url = root.appendingPathComponent("assets/fonts/\(file)") as CFURL
    let descs = CTFontManagerCreateFontDescriptorsFromURL(url) as! [CTFontDescriptor]
    return CTFontCreateWithFontDescriptor(descs[0], size, nil)
}

// One text line, white on black, centred; py = vertical offset as a fraction of the height (up = positive), like TD.
func textPlane(_ text: String, _ f: CTFont, _ py: CGFloat) -> [UInt8] {
    var px = [UInt8](repeating: 0, count: W * H)
    if text.isEmpty { return px }
    let ctx = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W,
                        space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGImageAlphaInfo.none.rawValue)!
    let attr = [kCTFontAttributeName: f, kCTForegroundColorFromContextAttributeName: true] as [CFString: Any]
    let line = CTLineCreateWithAttributedString(NSAttributedString(string: text, attributes: attr as [NSAttributedString.Key: Any]))
    var ascent: CGFloat = 0, descent: CGFloat = 0, leading: CGFloat = 0
    let width = CGFloat(CTLineGetTypographicBounds(line, &ascent, &descent, &leading))
    ctx.setFillColor(gray: 1, alpha: 1)
    ctx.textPosition = CGPoint(x: (CGFloat(W) - width) / 2, y: CGFloat(H) / 2 + py * CGFloat(H) - (ascent - descent) / 2)
    CTLineDraw(line, ctx)
    // CGContext rows are top-down in memory with a bottom-left origin for drawing: memory row 0 = top of the picture.
    return px
}

func logoRed() -> [UInt8] {
    let src = CGImageSourceCreateWithURL(root.appendingPathComponent("assets/logo/logo_neon.png") as CFURL, nil)!
    let img = CGImageSourceCreateImageAtIndex(src, 0, nil)!
    var rgba = [UInt8](repeating: 0, count: W * H * 4)
    let ctx = CGContext(data: &rgba, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4,
                        space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.draw(img, in: CGRect(x: 0, y: 0, width: W, height: H))
    return (0..<(W * H)).map { rgba[$0 * 4] }
}

func cgImage(_ r: [UInt8], _ g: [UInt8], _ w: Int, _ h: Int) -> CGImage {
    var rgba = [UInt8](repeating: 255, count: w * h * 4)
    for i in 0..<(w * h) { rgba[i * 4] = r[i]; rgba[i * 4 + 1] = g[i]; rgba[i * 4 + 2] = 0 }
    let provider = CGDataProvider(data: Data(rgba) as CFData)!
    return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4,
                   space: CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.last.rawValue),
                   provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
}

func save(_ img: CGImage, _ name: String) {
    let url = root.appendingPathComponent("assets/cyber/\(name)") as CFURL
    let dest = CGImageDestinationCreateWithURL(url, UTType.png.identifier as CFString, 1, nil)!
    CGImageDestinationAddImage(dest, img, nil)
    CGImageDestinationFinalize(dest)
    print("wrote assets/cyber/\(name) (\(img.width)x\(img.height))")
}

let ci = CIContext(options: [.workingColorSpace: NSNull()])
for s in 0..<3 {
    let signSize = min(150, 1150 / CGFloat(max(1, signs[s].count)))
    let subSize = min(44, 1000 / CGFloat(max(1, subs[s].count)))
    let r = s == 0 ? logoRed() : textPlane(signs[s], font("Monoton-Regular.ttf", signSize), 0.04)
    let g = textPlane(subs[s], font("Orbitron[wght].ttf", subSize), -0.17)
    let text = cgImage(r, g, W, H)
    save(text, "neon_text_\(s).png")
    // glow: half size, Gaussian blur (TD: Blur TOP size 24 at half resolution)
    let half = CIImage(cgImage: text).transformed(by: CGAffineTransform(scaleX: 0.5, y: 0.5))
    let blurred = half.clampedToExtent().applyingGaussianBlur(sigma: 6).cropped(to: CGRect(x: 0, y: 0, width: W / 2, height: H / 2))
    let glow = ci.createCGImage(blurred, from: blurred.extent, format: .RGBA8, colorSpace: nil)!
    save(glow, "neon_glow_\(s).png")
}
