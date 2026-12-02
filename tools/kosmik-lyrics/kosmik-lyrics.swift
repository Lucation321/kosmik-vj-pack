// kosmik-lyrics: the line that is being sung, as text in Arena (the Kosmik "Lyrics: Kinetic" visual). macOS 12+.
//   index <folder or file>...      make fingerprints of your own music and look up their synced lyrics once
//   run                            listen to the microphone, recognise the song, send its lines to Arena
//   run --file <audio> [--start s] [--pitch 1.02]   the same from a file instead of the mic (silent, for tests)
//   say <text>                     send one line by hand ("" clears)
//   options for run: --lead 0.2 (seconds early), --no-osc (print only), --online (Shazam's catalog: needs a signed app)
// Songs are recognised on this Mac against your own files (ShazamKit custom catalog): no account, and no audio leaves
// the computer. Lyrics: a .lrc file next to the song, else LRCLIB (gets artist and title, nothing more). They
// must match the song's length (+-5 s), because an edit or extended mix would show the wrong line.
// The microphone is only used while "run" is running. Files: ~/Library/Application Support/Kosmik Lyrics/
import AVFoundation
import CryptoKit
import Foundation
import ShazamKit

let home = FileManager.default.homeDirectoryForCurrentUser
let store = home.appendingPathComponent("Library/Application Support/Kosmik Lyrics")
let songsFile = store.appendingPathComponent("songs.json")
setvbuf(stdout, nil, _IOLBF, 0)
func fail(_ s: String) -> Never { print(s); exit(1) }

struct Song: Codable { var path: String, title: String, artist: String, length: Double, modified: Double, lrc: String? }

// ---------- OSC to Arena ----------
let osc = socket(AF_INET, SOCK_DGRAM, 0)
var arena = sockaddr_in()
arena.sin_family = sa_family_t(AF_INET); arena.sin_port = in_port_t(7000).bigEndian; arena.sin_addr.s_addr = inet_addr("127.0.0.1")
func pad(_ b: [UInt8]) -> [UInt8] { b + [UInt8](repeating: 0, count: 4 - b.count % 4) }
/// Letters the glyph atlas has (Latin-1); other scripts are written in Latin letters.
func fold(_ s: String) -> String {
    let t = s.replacingOccurrences(of: "’", with: "'").replacingOccurrences(of: "‘", with: "'").replacingOccurrences(of: "“", with: "\"")
        .replacingOccurrences(of: "”", with: "\"").replacingOccurrences(of: "…", with: "...").replacingOccurrences(of: "–", with: "-").replacingOccurrences(of: "—", with: "-")
    return String(t.precomposedStringWithCanonicalMapping.map { ch -> String in
        if ch.unicodeScalars.allSatisfy({ $0.value < 256 }) { return String(ch) }
        let l = String(ch).applyingTransform(.toLatin, reverse: false)?.applyingTransform(.stripDiacritics, reverse: false) ?? ""
        return l.unicodeScalars.allSatisfy { $0.value < 256 } ? l : ""
    }.joined())
}
var useOSC = true
func show(_ line: String) {
    let text = fold(line)
    print("> \(text)")
    guard useOSC else { return }
    for layer in 1...8 { for clip in 1...8 {  // every Kosmik clip of the 8 x 8 grid; Arena ignores addresses that don't exist
        let d = pad(Array("/composition/layers/\(layer)/clips/\(clip)/video/source/kosmik/text".utf8)) + pad(Array(",s".utf8)) + pad(Array(text.utf8))
        _ = withUnsafePointer(to: &arena) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { sendto(osc, d, d.count, 0, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) } }
    }}
}

// ---------- lyrics ----------
func parseLRC(_ s: String) -> [(t: Double, line: String)] {
    var out: [(Double, String)] = []
    let re = try! NSRegularExpression(pattern: #"\[(\d+):(\d+(?:\.\d+)?)\]"#)
    for raw in s.split(whereSeparator: \.isNewline).map(String.init) {
        let ns = raw as NSString, ms = re.matches(in: raw, range: NSRange(location: 0, length: ns.length))
        guard let last = ms.last else { continue }
        let text = ns.substring(from: NSMaxRange(last.range)).trimmingCharacters(in: .whitespaces)
        for m in ms { out.append((Double(ns.substring(with: m.range(at: 1)))! * 60 + Double(ns.substring(with: m.range(at: 2)))!, text)) }
    }
    return out.sorted { $0.0 < $1.0 }.map { (t: $0.0, line: $0.1) }
}
func get(_ path: String, _ q: [String: String]) -> Data? {
    var c = URLComponents(string: "https://lrclib.net" + path)!
    c.queryItems = q.map { URLQueryItem(name: $0.key, value: $0.value) }
    var r = URLRequest(url: c.url!, timeoutInterval: 15)
    r.setValue("kosmik-lyrics/1", forHTTPHeaderField: "User-Agent")
    let sem = DispatchSemaphore(value: 0); var out: Data?
    URLSession.shared.dataTask(with: r) { d, resp, _ in
        if (resp as? HTTPURLResponse)?.statusCode == 200 { out = d }
        sem.signal()
    }.resume()
    sem.wait()
    return out
}
struct Hit: Codable { var duration: Double?; var syncedLyrics: String? }
func findLyrics(_ song: Song) -> String? {
    let side = URL(fileURLWithPath: song.path).deletingPathExtension().appendingPathExtension("lrc")
    if let s = try? String(contentsOf: side, encoding: .utf8), !parseLRC(s).isEmpty { return s }
    let first = song.artist.components(separatedBy: CharacterSet(charactersIn: ",;&")).first!.trimmingCharacters(in: .whitespaces)
    let bare = song.title.replacingOccurrences(of: #"\s*[\(\[].*?[\)\]]"#, with: "", options: .regularExpression)
    for (a, t) in [(song.artist, song.title), (first, bare)] where !a.isEmpty && !t.isEmpty {
        guard let d = get("/api/search", ["artist_name": a, "track_name": t]), let hits = try? JSONDecoder().decode([Hit].self, from: d) else { continue }
        let ok = hits.filter { !($0.syncedLyrics ?? "").isEmpty && abs(($0.duration ?? -99) - song.length) <= 5 }
        if let best = ok.min(by: { abs($0.duration! - song.length) < abs($1.duration! - song.length) }) { return best.syncedLyrics }
    }
    return nil
}

// ---------- audio ----------
let mono = AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: 48000, channels: 1, interleaved: false)!
/// Reads seconds from a file as 48 kHz mono. rate != 1 = played faster with the pitch up (like a turntable).
func load(_ path: String, from: Double, seconds: Double, rate: Double = 1) throws -> AVAudioPCMBuffer {
    let f = try AVAudioFile(forReading: URL(fileURLWithPath: path)), sr = f.processingFormat.sampleRate
    f.framePosition = min(f.length, AVAudioFramePosition(from * sr))
    let want = AVAudioFrameCount(max(1, min(seconds * sr, Double(f.length - f.framePosition))))
    let b = AVAudioPCMBuffer(pcmFormat: f.processingFormat, frameCapacity: want)!
    try f.read(into: b, frameCount: want)
    return resample(b, sr * rate)
}
/// Reads the samples as if recorded at sourceRate, gives 48 kHz mono.
func resample(_ b: AVAudioPCMBuffer, _ sourceRate: Double) -> AVAudioPCMBuffer {
    let ch = Int(b.format.channelCount), n = Int(b.frameLength)
    let m = AVAudioPCMBuffer(pcmFormat: AVAudioFormat(commonFormat: .pcmFormatFloat32, sampleRate: sourceRate, channels: 1, interleaved: false)!, frameCapacity: AVAudioFrameCount(n + 1))!
    m.frameLength = AVAudioFrameCount(n)
    let o = m.floatChannelData![0]
    for i in 0..<n { var s: Float = 0; for c in 0..<ch { s += b.floatChannelData![c][i] }; o[i] = s / Float(ch) }
    if sourceRate == 48000 { return m }
    let out = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: AVAudioFrameCount(Double(n) * 48000 / sourceRate) + 8192)!
    var done = false
    AVAudioConverter(from: m.format, to: mono)!.convert(to: out, error: nil) { _, s in
        if done { s.pointee = .endOfStream; return nil }
        done = true; s.pointee = .haveData; return m
    }
    return out
}
func signature(_ b: AVAudioPCMBuffer) throws -> SHSignature {
    let g = SHSignatureGenerator()
    try g.append(b, at: nil)
    return g.signature()
}
func loadSongs() -> [String: Song] {
    (try? JSONDecoder().decode([String: Song].self, from: Data(contentsOf: songsFile))) ?? [:]
}

// ---------- index ----------
func index(_ roots: [String]) {
    try? FileManager.default.createDirectory(at: store.appendingPathComponent("signatures"), withIntermediateDirectories: true)
    var songs = loadSongs(), files: [URL] = []
    let kinds: Set<String> = ["mp3", "m4a", "aac", "flac", "wav", "aif", "aiff"]
    for r in roots {
        let u = URL(fileURLWithPath: r)
        var dir: ObjCBool = false
        guard FileManager.default.fileExists(atPath: u.path, isDirectory: &dir) else { print("not found: \(r)"); continue }
        if dir.boolValue { files += (FileManager.default.enumerator(at: u, includingPropertiesForKeys: nil)?.allObjects as? [URL]) ?? [] } else { files.append(u) }
    }
    files = files.filter { kinds.contains($0.pathExtension.lowercased()) }
    var withLyrics = 0, made = 0
    for (i, u) in files.enumerated() {
        autoreleasepool {
            let id = SHA256.hash(data: Data(u.path.utf8)).prefix(10).map { String(format: "%02x", $0) }.joined()
            let sig = store.appendingPathComponent("signatures/\(id).shazamsignature")
            let mod = ((try? FileManager.default.attributesOfItem(atPath: u.path)[.modificationDate]) as? Date)?.timeIntervalSince1970 ?? 0
            if let s = songs[id], s.modified == mod, s.lrc != nil, FileManager.default.fileExists(atPath: sig.path) { withLyrics += 1; return }
            guard let f = try? AVAudioFile(forReading: u) else { print("can't read \(u.lastPathComponent)"); return }
            let len = Double(f.length) / f.processingFormat.sampleRate
            if len < 45 || len > 900 { return }  // samples and whole DJ sets
            let name = u.deletingPathExtension().lastPathComponent, dash = name.range(of: " - ")
            var title = dash.map { String(name[$0.upperBound...]) } ?? name, artist = dash.map { String(name[..<$0.lowerBound]) } ?? ""
            let items = AVURLAsset(url: u).commonMetadata
            if let t = items.first(where: { $0.commonKey == .commonKeyTitle })?.stringValue, !t.isEmpty { title = t }
            if let a = items.first(where: { $0.commonKey == .commonKeyArtist })?.stringValue, !a.isEmpty { artist = a }
            var song = Song(path: u.path, title: title, artist: artist, length: len, modified: mod, lrc: nil)
            do {
                if songs[id]?.modified != mod || !FileManager.default.fileExists(atPath: sig.path) {
                    try signature(load(u.path, from: 0, seconds: len)).dataRepresentation.write(to: sig)
                }
            } catch { print("no fingerprint for \(u.lastPathComponent): \(error.localizedDescription)"); return }
            song.lrc = findLyrics(song)
            songs[id] = song; made += 1
            if song.lrc != nil { withLyrics += 1 }
            print("\(i + 1)/\(files.count) \(artist) - \(title): \(song.lrc == nil ? "no lyrics" : "lyrics")")
            if made % 25 == 0 { try? JSONEncoder().encode(songs).write(to: songsFile) }
        }
    }
    do { try JSONEncoder().encode(songs).write(to: songsFile) } catch { fail("could not save: \(error)") }
    print("\(songs.count) songs indexed, \(songs.values.filter { $0.lrc != nil }.count) with synced lyrics")
}

// ---------- run ----------
final class Player: NSObject, SHSessionDelegate {
    let songs: [String: Song], lead: Double, online: Bool, catalog = SHCustomCatalog()
    var ring: [Float] = [], ringEnd = Date()               // last 12 s at 48 kHz; when its last sample was heard
    let lock = NSLock()
    var session: SHSession!, trying: [Double] = [], rate = 1.0, queryEnd = Date(), queryLen = 0.0, busy = false, asked = Date.distantPast
    var snap: [Float] = []
    var id: String?, lines: [(t: Double, line: String)] = [], pos = 0.0, posAt = Date(), speed = 1.0, lastMatch = Date.distantPast, shown = ""
    static let rates = [1.0, 0.97, 1.03, 0.94, 1.06, 0.92, 1.08]  // a match alone bears about +-2 % of pitch

    init(lead: Double, online: Bool) throws {
        songs = loadSongs(); self.lead = lead; self.online = online
        super.init()
        if !online {
            for (id, s) in songs {
                guard let d = try? Data(contentsOf: store.appendingPathComponent("signatures/\(id).shazamsignature")), let sig = try? SHSignature(dataRepresentation: d) else { continue }
                try catalog.addReferenceSignature(sig, representing: [SHMediaItem(properties: [.title: s.title, .artist: s.artist, SHMediaItemProperty("kosmikID"): id])])
            }
            if songs.isEmpty { fail("no songs indexed yet: kosmik-lyrics index <folder>") }
            print("\(songs.count) songs, \(songs.values.filter { $0.lrc != nil }.count) with lyrics")
        }
    }
    func feed(_ b: AVAudioPCMBuffer, _ end: Date) {
        lock.lock(); defer { lock.unlock() }
        ring.append(contentsOf: UnsafeBufferPointer(start: b.floatChannelData![0], count: Int(b.frameLength)))
        if ring.count > 48000 * 12 { ring.removeFirst(ring.count - 48000 * 12) }
        ringEnd = end
    }
    func tick() {
        let now = Date()
        // recognise: every 4 s while unknown, every 10 s to stay in time
        if !busy, now.timeIntervalSince(asked) > (id == nil ? 4 : 10) {
            lock.lock(); snap = Array(ring.suffix(48000 * 10)); queryEnd = ringEnd; lock.unlock()
            let level = snap.map { abs($0) }.max() ?? 0
            if snap.count >= 48000 * 6, level > 0.002 {
                asked = now; busy = true; queryLen = Double(snap.count) / 48000
                trying = online ? [1] : (rate == 1 ? Player.rates : [rate] + Player.rates.filter { $0 != rate })
                next()
            }
        }
        if id != nil, now.timeIntervalSince(lastMatch) > 35 { print("- song gone"); id = nil; lines = []; rate = 1 }
        // the line that is on now, a little early; long pauses (12 s after a line) are empty
        var line = ""
        if id != nil {
            let t = pos + now.timeIntervalSince(posAt) * speed + lead
            if let l = lines.last(where: { $0.t <= t }), t - l.t < 12 { line = l.line }
        }
        if line != shown { shown = line; show(line) }
    }
    func next() {  // one rate after the other: the mic's audio with the pitch undone
        guard !trying.isEmpty else { busy = false; return }
        let r = trying.removeFirst()
        do {
            let n = min(snap.count, Int(48000 * 11.2 / r * min(1, r)))
            let raw = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: AVAudioFrameCount(n))!
            raw.frameLength = AVAudioFrameCount(n)
            snap.suffix(n).withUnsafeBufferPointer { raw.floatChannelData![0].update(from: $0.baseAddress!, count: n) }
            queryLen = Double(n) / 48000
            tryRate = r
            session = online ? SHSession() : SHSession(catalog: catalog)
            session.delegate = self
            session.match(try signature(r == 1 ? raw : resample(raw, 48000 / r)))
        } catch { print("match: \(error.localizedDescription)"); busy = false }
    }
    var tryRate = 1.0
    func session(_ s: SHSession, didFind m: SHMatch) { DispatchQueue.main.async { self.found(s, m) } }
    func session(_ s: SHSession, didNotFindMatchFor x: SHSignature, error: Error?) {
        DispatchQueue.main.async {
            guard s === self.session else { return }
            if let e = error as NSError? {
                if e.code == 202 { fail("Shazam's online catalog needs a signed app with the ShazamKit entitlement. Use your own index instead (without --online).") }
                print("match: \(e.localizedDescription)"); self.busy = false; return
            }
            self.next()
        }
    }
    func found(_ s: SHSession, _ m: SHMatch) {
        guard s === session, let item = m.mediaItems.first else { return }
        busy = false
        let key = item[SHMediaItemProperty("kosmikID")] as? String ?? "online:" + (item.title ?? "")
        let sp = tryRate == 1 ? 1 + Double(item.frequencySkew) : (1 + Double(item.frequencySkew)) / (1 / tryRate)
        let p = item.matchOffset + queryLen * sp
        if key == id {
            let expect = pos + queryEnd.timeIntervalSince(posAt) * speed
            if abs(p - expect) > 0.3 { print(String(format: "- resync %+.2f s", p - expect)) }
        } else {
            let song = songs[key]
            print(String(format: "- %@ - %@ at %.1f s, speed %.3f%@", item.artist ?? "", item.title ?? "", p, sp, song?.lrc == nil ? " (no lyrics)" : ""))
            lines = parseLRC(song?.lrc ?? "")
            if online, song == nil, let t = item.title, let a = item.artist {
                let key0 = key
                DispatchQueue.global().async {
                    let d = get("/api/search", ["artist_name": a, "track_name": t]).flatMap { try? JSONDecoder().decode([Hit].self, from: $0) }
                    let l = parseLRC(d?.first(where: { !($0.syncedLyrics ?? "").isEmpty })?.syncedLyrics ?? "")
                    DispatchQueue.main.async { if self.id == key0 { self.lines = l } }
                }
            }
        }
        id = key; pos = p; posAt = queryEnd; speed = sp; rate = tryRate; lastMatch = Date()
    }
}

var args = Array(CommandLine.arguments.dropFirst())
func option(_ n: String) -> String? {
    guard let i = args.firstIndex(of: n), i + 1 < args.count else { return nil }
    let v = args[i + 1]; args.removeSubrange(i...i + 1); return v
}
func flag(_ n: String) -> Bool { guard let i = args.firstIndex(of: n) else { return false }; args.remove(at: i); return true }

switch args.first {
case "index" where args.count > 1: index(Array(args.dropFirst()))
case "say": show(args.dropFirst().joined(separator: " "))
case "run":
    let file = option("--file"), start = Double(option("--start") ?? "0") ?? 0, pitch = Double(option("--pitch") ?? "1") ?? 1
    let lead = Double(option("--lead") ?? "0.2") ?? 0.2
    useOSC = !flag("--no-osc")
    let player: Player
    do { player = try Player(lead: lead, online: flag("--online")) } catch { fail("catalog: \(error)") }
    let engine = AVAudioEngine()
    if let file = file {  // silent: the samples go to the recogniser only, in real time
        guard let all = try? load(file, from: start, seconds: 1e5, rate: pitch) else { fail("can't read \(file)") }
        let t0 = Date(); var sent = 0
        Timer.scheduledTimer(withTimeInterval: 0.1, repeats: true) { _ in
            let upTo = min(Int(all.frameLength), Int(Date().timeIntervalSince(t0) * 48000))
            if upTo == sent { show(""); exit(0) }
            let b = AVAudioPCMBuffer(pcmFormat: mono, frameCapacity: AVAudioFrameCount(upTo - sent))!
            b.frameLength = AVAudioFrameCount(upTo - sent)
            b.floatChannelData![0].update(from: all.floatChannelData![0] + sent, count: upTo - sent)
            sent = upTo
            player.feed(b, t0.addingTimeInterval(Double(sent) / 48000))
        }
    } else {
        let input = engine.inputNode, f = input.outputFormat(forBus: 0)
        guard f.sampleRate > 0 else { fail("no microphone") }
        input.installTap(onBus: 0, bufferSize: 4800, format: f) { b, _ in player.feed(resample(b, f.sampleRate), Date()) }
        do { try engine.start() } catch { fail("microphone: \(error.localizedDescription) (System Settings > Privacy & Security > Microphone)") }
        print("listening (Ctrl-C stops)")
    }
    signal(SIGINT, SIG_IGN)
    let stop = DispatchSource.makeSignalSource(signal: SIGINT, queue: .main)
    stop.setEventHandler { show(""); exit(0) }
    stop.resume()
    Timer.scheduledTimer(withTimeInterval: 0.05, repeats: true) { _ in player.tick() }
    RunLoop.main.run()
default:
    print("usage: kosmik-lyrics index <folder>... | run [--file f --start s --pitch p] [--lead s] [--no-osc] [--online] | say <text>")
}
