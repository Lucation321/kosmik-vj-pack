// Kosmik shader prelude: uniforms every visual can use (set by the plugin each frame).
uniform vec4 uAudio;  // low, mid, high, beat
uniform vec4 uCtl;    // intensity, speed, organic, hue
uniform vec4 uTime;   // phase, aspect, glitch, beatcount
uniform vec4 uExtra;  // scene, drive, 0, 0
uniform vec4 uMeters; // raw built-in bands + beat, for the debug view
uniform vec4 uHost;   // bpm / 200, bar phase, fft data seen (0/1), debug on
