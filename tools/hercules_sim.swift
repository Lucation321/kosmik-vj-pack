// Hercules stand-in for testing the Arena MIDI preset without the controller (macOS, CoreMIDI).
// Build: swiftc -O -o /tmp/hercules_sim tools/hercules_sim.swift
// Run:   /tmp/hercules_sim script.txt   or   tail -f cmds.txt | /tmp/hercules_sim -   (stays open, for live tests)
// Creates a virtual MIDI source "Kosmik Hercules Sim" (Arena hears it as any other device; the preset uses device
// hash 0) and a virtual destination "DJControl Mix Ultra" that prints what Arena sends back (pad lights).
// Script lines: "note CH NUM VEL", "cc CH NUM VAL" (channels 1-16), "wait SECONDS", "# comment".
import CoreMIDI
import Foundation

var client = MIDIClientRef()
MIDIClientCreate("kosmik-hercules-sim" as CFString, nil, nil, &client)
var source = MIDIEndpointRef()
MIDISourceCreate(client, "Kosmik Hercules Sim" as CFString, &source)
var dest = MIDIEndpointRef()
let start = Date()
MIDIDestinationCreateWithBlock(client, "DJControl Mix Ultra" as CFString, &dest) { list, _ in
    var p = list.pointee.packet
    for _ in 0..<list.pointee.numPackets {
        let bytes = withUnsafeBytes(of: p.data) { Array($0.prefix(Int(p.length))) }
        print(String(format: "%7.2f  LED out: %@", Date().timeIntervalSince(start), bytes.map { String(format: "%02X", $0) }.joined(separator: " ")))
        fflush(stdout)
        p = MIDIPacketNext(&p).pointee
    }
}

func send(_ bytes: [UInt8]) {
    var list = MIDIPacketList()
    let p = MIDIPacketListInit(&list)
    _ = MIDIPacketListAdd(&list, 1024, p, 0, bytes.count, bytes)
    MIDIReceived(source, &list)
}

func run(_ line: Substring) {
    let w = line.split(separator: " ").map(String.init)
    guard let cmd = w.first, !cmd.hasPrefix("#") else { return }
    let n = w.dropFirst().compactMap { Double($0) }
    switch cmd {
    case "wait":
        RunLoop.current.run(until: Date().addingTimeInterval(n.first ?? 1))
    case "note" where n.count == 3:
        send([UInt8(0x90 + Int(n[0]) - 1), UInt8(n[1]), UInt8(n[2])])
        print(String(format: "%7.2f  sent %@", Date().timeIntervalSince(start), String(line))); fflush(stdout)
    case "cc" where n.count == 3:
        send([UInt8(0xB0 + Int(n[0]) - 1), UInt8(n[1]), UInt8(n[2])])
        print(String(format: "%7.2f  sent %@", Date().timeIntervalSince(start), String(line))); fflush(stdout)
    default:
        print("? \(line)")
    }
}

// A file runs and ends; "-" reads stdin line by line as it comes (e.g. `tail -f cmds.txt | hercules_sim -`).
let path = CommandLine.arguments.count > 1 ? CommandLine.arguments[1] : "-"
if path == "-" {
    while let line = readLine() { run(Substring(line)) }
} else {
    for line in ((try? String(contentsOfFile: path, encoding: .utf8)) ?? "").split(separator: "\n") { run(line) }
}
