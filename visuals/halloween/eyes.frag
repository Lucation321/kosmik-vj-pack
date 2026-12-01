// Eyes: translated from the TouchDesigner rig (hw_eyes.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Halloween / Eyes: darkness full of glowing eyes that blink and look around, transparent background.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 1, 1)
// An eye = an almond (the overlap of two circles through its corners and lid tips; the lid tips close for a blink),
// an iris that follows a point wandering over the screen, a pupil and a glint. Pairs sit in a jittered grid; each pair
// blinks on its own slow schedule and some sleep, and every beat opens all of them at once.
// At rest the eyes barely move; LOW makes them look around and blink more often. MID is how many eyes there are (on the
// giant eye: veins and iris detail). Bass widens the cat slits and the giant pupil, highs sharpen the glow.
// Scenes: 0 cat eyes (yellow-green, slit pupils), 1 red eyes in the woods, 2 one giant eye.

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 9.1; a *= 0.5; }
    return s;
}
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

float T, BEAT;

// signed distance to an almond eye with half-width a and half-height b (b > 0)
float almond(vec2 p, float a, float b) {
    b = max(b, 0.002);
    float R = (a * a + b * b) / (2.0 * b);
    return max(length(p - vec2(0.0, b - R)), length(p - vec2(0.0, R - b))) - R;
}

// small eye for the crowd scenes: colour + alpha
vec4 smallEye(vec2 p, float a, float open, vec2 look, float cat, float px) {
    float b = a * 0.55 * open;
    float d = almond(p, a, b);
    float fill = smoothstep(px, -px, d);
    vec3 iris = cat > 0.5 ? mix(vec3(0.55, 0.9, 0.1), vec3(1.0, 0.85, 0.15), smoothstep(0.0, a, length(p))) :
                            mix(vec3(1.0, 0.75, 0.3), vec3(0.95, 0.08, 0.02), smoothstep(0.0, a * 0.8, length(p)));
    vec2 q = p - look * a * 0.35;
    float pupil = cat > 0.5 ? length(q / vec2(a * (0.1 + 0.12 * uAudio.x), a * 0.5)) - 1.0 : length(q) / (a * 0.22) - 1.0;
    vec3 c = iris * (0.75 + 0.5 * smoothstep(0.0, -a * 0.4, d));
    c *= smoothstep(-0.05, 0.25, pupil);
    c += vec3(1.0) * smoothstep(a * 0.09, a * 0.04, length(q - vec2(a * 0.18, a * 0.15))) * 0.8;
    vec3 glow = (cat > 0.5 ? vec3(0.6, 0.9, 0.2) : vec3(1.0, 0.1, 0.02)) * exp(-max(d, 0.0) / (a * 0.35)) * (0.35 + 0.4 * uAudio.z) * open;
    return vec4(c * fill + glow * (1.0 - fill), max(fill, 0.0));
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    T = uTime.x;
    BEAT = clamp(uAudio.w, 0.0, 1.0);
    float org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float px = 1.0 / 720.0;
    vec2 target = vec2(0.6 * sin(T * 0.7), 0.3 * sin(T * 0.93 + 1.0));
    vec3 col = vec3(0.0);
    float alpha = 0.0;

    if (scene < 1.5) {
        float cat = scene < 0.5 ? 1.0 : 0.0;
        if (cat < 0.5) {
            // faint trunks in a red haze behind the red eyes
            float hz = fbm(p * vec2(2.0, 1.0) + vec2(T * 0.1, 0.0));
            col += vec3(0.14, 0.02, 0.02) * hz * hz * smoothstep(0.5, -0.5, p.y);
        }
        float dens = 0.15 + 0.6 * org;
        vec2 cs = vec2(0.26, 0.17);
        for (int ox = -1; ox <= 1; ox++) {
            for (int oy = -1; oy <= 1; oy++) {
                vec2 cell = floor(p / cs) + vec2(ox, oy);
                vec2 hh = h22(cell);
                if (h21(cell * 1.7 + 3.0) > dens) continue;
                vec2 ctr = (cell + 0.5 + (hh - 0.5) * 0.5) * cs;
                float sz = 0.02 + 0.02 * hh.x;
                float sep = sz * 2.6;
                // blink schedule: a slow cycle per pair, some sleep through it; a beat opens everyone
                float ph = fract(T * (0.5 + hh.y) + hh.x * 7.0);
                float open = smoothstep(0.0, 0.04, ph) * smoothstep(0.12, 0.08, abs(ph - 0.5) - 0.38);
                open = mix(open, 0.0, step(0.75, h21(cell + 9.0)) * (1.0 - smoothstep(0.0, 0.3, BEAT)));
                open = max(open, smoothstep(0.1, 0.6, BEAT));
                vec2 look = target - ctr;
                look = look / max(length(look), 0.4);
                for (int s = -1; s <= 1; s += 2) {
                    vec2 lp = p - ctr - vec2(float(s) * sep * 0.5, 0.0);
                    if (cat < 0.5) lp.y += float(s) * lp.x * 0.25;          // a little slant: angry
                    vec4 e = smallEye(lp, sz, open, look, cat, px);
                    col = col * (1.0 - e.a) + e.rgb;
                    alpha = max(alpha, e.a);
                }
            }
        }
    } else {
        // one giant eye
        float a = 0.72;
        float bl = fract(T * 0.6);
        float open = 1.0 - smoothstep(0.0, 0.03, bl) * smoothstep(0.1, 0.06, bl);
        open = min(1.0, open * (0.92 + 0.15 * BEAT));
        float b = 0.4 * open;
        float d = almond(p, a, b);
        float inside = smoothstep(px * 2.0, -px * 2.0, d);
        vec2 look = target * vec2(0.35, 0.2);
        vec2 q = p - look;
        float r = length(q), an = atan(q.y, q.x);
        // sclera with veins creeping in from the corners
        float veinAmt = 0.3 + 0.7 * org;
        float vr = 1.0 - abs(vnoise(vec2(an * 6.0 + fbm(p * 6.0) * 2.0, r * 3.0)) * 2.0 - 1.0);
        float vein = pow(vr, 18.0) * smoothstep(0.25, 0.6, r) * veinAmt;
        vec3 sclera = mix(vec3(0.9, 0.87, 0.8), vec3(0.75, 0.62, 0.6), smoothstep(0.2, 0.7, length(p / vec2(a, b + 0.01))));
        sclera = mix(sclera, vec3(0.7, 0.05, 0.05), clamp(vein, 0.0, 1.0));
        // iris: radial fibres, dark limbal ring
        float ir = 0.24;
        float fib = vnoise(vec2(an * (18.0 + 30.0 * org), r * 9.0)) * 0.6 + vnoise(vec2(an * 50.0, r * 20.0)) * 0.4;
        vec3 iris = mix(vec3(0.1, 0.35, 0.08), vec3(0.85, 0.6, 0.1), smoothstep(0.05, ir, r) * 0.6 + fib * 0.4);
        iris *= mix(1.0, 0.25, smoothstep(ir * 0.8, ir, r));
        float pr = 0.06 + 0.06 * uAudio.x + 0.015 * sin(T * 2.0) - 0.03 * BEAT;
        vec3 eye = mix(sclera, iris, smoothstep(ir + px * 2.0, ir - px * 2.0, r));
        eye *= smoothstep(pr - px * 2.0, pr + px * 2.0, r);
        eye += vec3(1.0) * smoothstep(0.035, 0.02, length(q - vec2(0.07, 0.07))) * 0.9;
        eye *= mix(0.45, 1.0, smoothstep(0.0, -0.08, d));
        // lids and skin around it
        float lid = smoothstep(0.0, 0.05, d) * smoothstep(0.35, 0.0, d);
        vec3 skin = vec3(0.16, 0.07, 0.12) * lid;
        col = eye * inside + skin * (1.0 - inside);
        col += vec3(0.6, 0.9, 0.3) * exp(-max(d, 0.0) * 18.0) * 0.08 * (1.0 - inside);
        alpha = max(inside, lid * 0.6);
    }

    col = hueShift(col, uCtl.w * 6.28318) * uCtl.x;
    fragColor = (vec4(max(col, 0.0), alpha * uCtl.x));
}
