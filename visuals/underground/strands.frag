// Strands: translated from the TouchDesigner rig (ug_strands.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Underground / Strands: a nest of wobbly closed loops (after the "chaos circles" pattern). Static at rest.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// LOW (speed) lets the loops crawl, MID (organic) makes them wilder, bass breathes the ring,
// beats flash single strands. Scenes: 0 one ring, 1 off-centre spiral, 2 three small nests.

float hash(float n) { return fract(sin(n * 91.345) * 47453.5453); }

float nest(vec2 uv, float t, float organic, float low, float beat, float beatcount, float px, float salt) {
    float v = 0.0;
    for (int i = 0; i < 34; i++) {
        float fi = float(i) + salt;
        float h1 = hash(fi), h2 = hash(fi + 1.3), h3 = hash(fi + 2.7);
        vec2 c = (vec2(h1, h2) - 0.5) * (0.02 + 0.08 * organic);
        vec2 q = uv - c;
        float r = length(q), a = atan(q.y, q.x);
        float R = (0.2 + 0.2 * h3) * (1.0 + low * 0.07);
        float w = 0.012 + 0.07 * organic;
        float rr = R + w * (sin(a * 2.0 + h1 * 6.28 + t * 0.5) + 0.6 * sin(a * 3.0 + h2 * 6.28 - t * 0.37) + 0.35 * sin(a * 5.0 + fi));
        float on = 1.0 - smoothstep(px * 0.4, px * 1.4, abs(r - rr));
        float flash = step(hash(fi + mod(floor(beatcount), 61.0) * 3.3), beat * 0.2);
        v += on * (0.3 + 0.7 * flash);
    }
    return v;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float px = 1.0 / 720.0;
    float t = uTime.x, organic = uCtl.z, low = uAudio.x, beat = uAudio.w, bc = uTime.w;
    float v;
    if (scene < 0.5) {
        v = nest(uv, t, organic, low, beat, bc, px, 0.0);
    } else if (scene < 1.5) {
        float k = 1.0 + 0.6 * length(uv);
        v = nest(uv * k + vec2(0.06, 0.0), t * 1.3, organic + 0.2, low, beat, bc, px * k, 50.0);
    } else {
        v = 0.0;
        for (int n = 0; n < 3; n++) {
            vec2 o = vec2(float(n - 1) * 0.6, 0.0);
            v += nest((uv - o) * 2.2, t, organic, low, beat, bc, px * 2.2, float(n) * 40.0);
        }
    }
    v = min(v, 1.0) * (0.35 + 0.65 * uCtl.x);
    fragColor = (vec4(vec3(v), 1.0));
}
