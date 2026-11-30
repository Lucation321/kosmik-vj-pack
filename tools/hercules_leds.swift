// Hercules DJControl Mix Ultra light test (macOS): swiftc -O -o /tmp/hercules_leds tools/hercules_leds.swift && /tmp/hercules_leds
import CoreMIDI
import Foundation
// Sends LED test patterns to the Hercules DJControl Mix Ultra (USB MIDI destination).
func name(_ o: MIDIObjectRef) -> String { var s: Unmanaged<CFString>?; MIDIObjectGetStringProperty(o, kMIDIPropertyDisplayName, &s); return (s?.takeRetainedValue() as String?) ?? "?" }
var dest: MIDIEndpointRef = 0
for i in 0..<MIDIGetNumberOfDestinations() { let d = MIDIGetDestination(i); if name(d).contains("DJControl Mix Ultra") { dest = d } }
guard dest != 0 else { print("Hercules destination not found"); exit(1) }
var client = MIDIClientRef(); MIDIClientCreate("kosmik-led-test" as CFString, nil, nil, &client)
var port = MIDIPortRef(); MIDIOutputPortCreate(client, "out" as CFString, &port)
func send(_ bytes: [UInt8]) {
    var list = MIDIPacketList(); var p = MIDIPacketListInit(&list)
    p = MIDIPacketListAdd(&list, 1024, p, 0, bytes.count, bytes)
    MIDISend(port, dest, &list)
}
func note(_ ch: Int, _ n: Int, _ v: Int) { send([UInt8(0x90 + ch - 1), UInt8(n), UInt8(v)]) }
let pads = Array(1...8) + Array(17...24) + Array(33...40) + Array(49...56)
let deckButtons = [5, 6, 7, 8, 13, 14, 16, 17, 18, 19]
func speak(_ text: String) {
    let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/say")
    p.arguments = ["-a", "MacBook Pro Speakers", "-r", "185", text]
    try? p.run(); p.waitUntilExit()
}
func stage(_ label: String, _ spoken: String, _ seconds: Double, _ body: () -> Void) {
    print(String(format: "%@  %@", ISO8601DateFormatter().string(from: Date()), label)); fflush(stdout)
    speak(spoken); body(); Thread.sleep(forTimeInterval: seconds)
}
func allOff() { for ch in [2, 3] { for n in deckButtons { note(ch, n, 0) } }; for ch in [7, 8] { for n in pads + Array(65...96) { note(ch, n, 0) } }; note(1, 1, 0); note(1, 2, 0) }
allOff(); Thread.sleep(forTimeInterval: 1)
speak("Hercules light test. Watch the controller. Everything goes dark between the steps.")
stage("A: LEFT deck buttons on (shift, sync, cue, play, headphone, load, 4 mode buttons)", "Step A. Left deck buttons. Shift, sync, cue, play, headphones, load, and the four mode buttons.", 8) { for n in deckButtons { note(2, n, 127) } }
allOff()
Thread.sleep(forTimeInterval: 1)
stage("B: LEFT pads on (all 4 banks)", "Step B. All eight left pads.", 8) { for n in pads { note(7, n, 127) } }
allOff()
Thread.sleep(forTimeInterval: 1)
stage("C: RIGHT deck buttons + RIGHT pads on", "Step C. The right deck. Its buttons and all eight right pads.", 8) { for n in deckButtons { note(3, n, 127) }; for n in pads { note(8, n, 127) } }
allOff()
Thread.sleep(forTimeInterval: 1)
stage("D: LEFT pads, different velocity per pad (1,16,32,48,64,80,96,127) = colour test", "Step D. Left pads again, each one a different strength, from very faint on pad one to full on pad eight. Look for different colours or brightness.", 10) {
    let vel = [1, 16, 32, 48, 64, 80, 96, 127]
    for b in [0, 16, 32, 48] { for i in 0..<8 { note(7, 1 + b + i, vel[i]) } }
}
allOff()
stage("E: all off", "Test finished. Everything should be dark now.", 0) {}
print("done")
