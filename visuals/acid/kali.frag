// Kali: translated from the TouchDesigner rig (ac_kali.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid / Kali: kaleidoscope folded Kaliset (Kali's p = abs(p) / dot(p,p) - c), coloured by orbit averaging.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still mandala. LOW turns the kaleidoscope and drifts c, MID adds mirror segments and iterations,
// the bass breathes the zoom, beats add a short flash in the brightest filaments.
// Scenes: 0 crystal mandala (6-fold), 1 star lace (8-fold), 2 deep cells (no mirror, zoomed).

vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d) { return a + b * cos(6.28318 * (c * t + d)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, organic = uCtl.z, hue = uCtl.w;
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    // kaleidoscope: fold the angle into segments
    float segs = scene < 0.5 ? 6.0 : (scene < 1.5 ? 8.0 : 1.0);
    segs += floor(organic * 4.0) * 2.0 * step(0.5, segs - 1.0);
    float ang = atan(uv.y, uv.x) + t * 0.25;
    float rad = length(uv);
    if (segs > 1.5) {
        float s = 6.28318 / segs;
        ang = abs(mod(ang, s) - 0.5 * s);
    }
    vec2 p = rad * vec2(cos(ang), sin(ang));
    float zoom = (scene > 1.5 ? 0.55 : 1.1) * (1.0 - 0.08 * uAudio.x);
    p = p * zoom + (scene > 1.5 ? vec2(0.3, 0.2) : vec2(0.0));

    vec2 c = scene < 0.5 ? vec2(0.78, 0.62) : (scene < 1.5 ? vec2(0.62, 0.55) : vec2(0.92, 0.48));
    c += 0.05 * vec2(sin(t * 0.31), cos(t * 0.23));
    int it = 8 + int(organic * 5.0);
    float acc = 0.0, w = 0.0, prev = 0.0, mn = 1e9;
    for (int i = 0; i < 18; i++) {
        if (i >= it) break;
        p = abs(p) / dot(p, p) - c;
        float l = length(p);
        acc += exp(-4.0 * abs(l - prev));            // stable orbits glow (Kali-style averaging)
        prev = l;
        mn = min(mn, l);
        w += 1.0;
    }
    acc /= w;
    float v = pow(acc, 1.3);
    vec3 col = pal(mn * 1.4 + acc + hue + t * 0.04, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0, 0.33, 0.67) + vec3(0.8, 0.1, 0.4)) * v * 3.0;
    col += vec3(1.0, 0.9, 1.0) * pow(v, 6.0) * (0.4 + 0.8 * uAudio.w);
    col *= smoothstep(0.0, 0.08, rad) * 0.25 + 0.75;
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
