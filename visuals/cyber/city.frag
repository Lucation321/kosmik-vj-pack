// City: translated from the TouchDesigner rig (cy_city.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / City: night skyline flyover, four parallax layers of towers with lit windows, fog and rain.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest a still skyline. LOW flies sideways past the city (near towers faster), MID is the weather: fog in
// the far layers and rain streaks. Beats switch a few windows, the bass lifts the neon strips.
// Scenes: 0 dusk (orange-magenta sky), 1 rain night (navy, heavy rain), 2 fog towers (tall, cyan haze).

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);
const vec3 WARM = vec3(1.0, 0.72, 0.38);

// one skyline layer: returns colour in rgb, coverage in a
vec4 layer(vec2 p, float L, float t, float scene, float bc) {
    float sc = 1.0 + L * 0.9;
    float x = p.x * (5.0 / sc) + t * (0.15 + 0.45 * L) + L * 37.0;
    float b = floor(x), fx = fract(x);
    float hb = h11(b + L * 13.1);
    float w = 0.55 + 0.4 * h11(b * 1.7 + L);
    float tall = scene > 1.5 ? 0.25 : 0.0;
    float top = -0.28 + (0.2 + 0.55 * hb * hb + tall * h11(b * 3.3)) * (0.75 + 0.12 * L) - 0.11 * L;
    float u = (fx - (0.5 - 0.5 * w)) / w;
    float aw = fwidth(x) / w + 1e-5;
    float inB = smoothstep(-aw, aw, u) * smoothstep(-aw, aw, 1.0 - u) * smoothstep(0.0015, -0.0015, p.y - top);
    // stepped crown on some towers
    if (hb > 0.6 && u > 0.2 && u < 0.8) inB = max(inB, smoothstep(0.0015, -0.0015, p.y - top - 0.03 * sc));
    if (inB < 0.001) return vec4(0.0);

    vec3 body = vec3(0.02, 0.015, 0.05) * (1.0 + 0.4 * L);
    float cols = 4.0 + floor(h11(b * 5.1) * 5.0);
    float rows = 60.0 / sc;
    vec2 wc = vec2(u * cols, (top - p.y) * rows);
    vec2 cell = floor(wc), wf = fract(wc);
    float win = step(0.18, wf.x) * step(wf.x, 0.78) * step(0.25, wf.y) * step(wf.y, 0.75) * step(0.6, top - p.y > 0.0 ? 1.0 : 0.0);
    float hw = h21(cell + vec2(b * 7.0, L * 11.0));
    float lit = step(0.62 - 0.1 * L, hw);
    // a few windows switch on the beat
    lit = abs(lit - step(0.985, h21(cell + vec2(b, mod(floor(bc), 61.0)))) * step(0.3, uAudio.w));
    float hc = h21(cell * 1.7 + b);
    vec3 wcol = hc < 0.65 ? WARM : (hc < 0.85 ? CYA : MAG);
    vec3 c = body + wcol * win * lit * (0.35 + 0.65 * h21(cell + 3.1)) * (0.6 + 0.15 * L);
    // neon strip on some towers
    if (h11(b * 9.7 + L) > 0.72) {
        float strip = smoothstep(0.03, 0.0, abs(u - 0.12)) * step(top - 0.35 * sc, p.y);
        c += (h11(b + 2.0) > 0.5 ? MAG : CYA) * strip * (0.8 + 0.8 * uAudio.x);
    }
    // red aviation light on the roof, blinking with the phase
    float rl = length((p - vec2(0.0, top + 0.004)) * vec2(1.0, 1.0)) ;
    float roofX = (b + 0.5 - L * 37.0 - t * (0.15 + 0.45 * L)) * sc / 5.0;
    float blink = step(0.5, fract(t * 0.8 + hb * 5.0));
    c += vec3(1.0, 0.1, 0.05) * exp(-length(vec2(p.x - roofX, p.y - top - 0.006)) * 600.0) * blink * step(0.5, hb) * 3.0;
    return vec4(c, inB);
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);

    vec3 skyTop, skyLow, fogCol;
    if (scene < 0.5)      { skyTop = vec3(0.03, 0.01, 0.08); skyLow = mix(MAG, ORA, 0.55) * 0.65; fogCol = mix(MAG, ORA, 0.4) * 0.45; }
    else if (scene < 1.5) { skyTop = vec3(0.0, 0.0, 0.03);  skyLow = vec3(0.12, 0.03, 0.2);       fogCol = vec3(0.18, 0.06, 0.28); }
    else                  { skyTop = vec3(0.0, 0.02, 0.04); skyLow = CYA * 0.25;                  fogCol = CYA * 0.28; }
    vec3 col = mix(skyLow, skyTop, smoothstep(-0.25, 0.45, p.y));

    float fogAmt = 0.25 + 0.6 * org + (scene > 1.5 ? 0.25 : 0.0);
    for (int i = 0; i < 4; i++) {
        float L = float(i);
        vec4 l = layer(p, L, t, scene, uTime.w);
        float f = clamp(fogAmt * (1.0 - L / 3.6), 0.0, 0.95);
        vec3 lc = mix(l.rgb, fogCol, f);
        col = mix(col, lc, l.a);
        // ground haze between layers
        col += fogCol * 0.18 * fogAmt * exp(-(p.y + 0.5) * 6.0) / (1.0 + L);
    }

    // rain: slanted streaks, amount = MID
    float rain = clamp(org * (scene > 0.5 && scene < 1.5 ? 1.3 : 0.8) - 0.1, 0.0, 1.0);
    if (rain > 0.0) {
        for (int k = 0; k < 2; k++) {
            float fk = float(k);
            vec2 q = vec2(p.x * (90.0 + 50.0 * fk) + p.y * 12.0, p.y);
            float c = floor(q.x);
            float hc = h11(c + fk * 31.0);
            float f = fract(q.y * (1.5 + hc) + t * (5.0 + 3.0 * hc) + hc * 10.0);
            float streak = smoothstep(0.0, 0.02, f) * smoothstep(0.12, 0.02, f) * smoothstep(0.35, 0.0, abs(fract(q.x) - 0.5));
            col += vec3(0.6, 0.75, 1.0) * streak * step(hc, rain) * (0.18 - 0.06 * fk);
        }
    }

    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
