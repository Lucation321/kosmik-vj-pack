// Kosmik shader header: put in front of every visual, pass and post shader (after "#version 410 core").
// It defines the names the TouchDesigner rig used, so TD shaders run with almost no edits (tools/td2ffgl.py).
uniform vec4 uAudio;   // low, mid, high, beat
uniform vec4 uCtl;     // intensity, speed, organic, hue
uniform vec4 uTime;    // phase (speed-integrated), aspect, glitch, beat count
uniform vec4 uExtra;   // scene, phase rate (units per second), Audio knob, seconds since the visual/scene changed
uniform vec4 uLook;    // active, pixel base, 0, 0 (post stages)
uniform vec4 uPost;    // glitch, time, beat, hue (post stages)
uniform vec4 uGlitch;  // = uPost (the Classic glitch stage)
uniform vec4 uMeters;  // raw bands + beat (debug view)
uniform vec4 uHost;    // bpm / 200, bar phase, fft seen, debug
uniform vec2 resolution;
uniform float uSeconds; // wall-clock seconds
struct TDTexInfo { vec4 res; vec4 depth; };
uniform sampler2D sTD2DInputs[4];
uniform TDTexInfo uTD2DInfos[4];   // res = (1/w, 1/h, w, h)
uniform TDTexInfo uTDOutputInfo;
in vec2 i_uv;
out vec4 fragColor;
#define vUV vec3(i_uv, 0.0)
#define TDOutputSwizzle(c) (c)
