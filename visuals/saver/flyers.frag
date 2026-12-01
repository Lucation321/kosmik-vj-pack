// Flyers: translated from the TouchDesigner rig (sv_flyers.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver / Flyers: a flock of winged objects crossing the screen diagonally, our own cast instead of the classic one:
// vinyl records, cassettes, speakers and disco balls, all drawn in code with cartoon outlines.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Three depth layers drift towards the bottom left (far ones smaller, darker, slower). At rest they hang in the air
// with their wings half open; LOW is the flight and flap speed, MID the flock size. Bass pumps the speaker cones and
// the disco sparkles, beats flash the record labels and the mirror tiles.
// Scenes: 0 winged vinyl records (a few cassettes), 1 cassettes and speakers, 2 disco balls over drifting light spots.

float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdEll(vec2 p, vec2 r) { return (length(p / r) - 1.0) * min(r.x, r.y); }

float AA;
// paint a shape with a dark outline over dst
void paint(inout vec4 dst, float d, vec3 c) {
    float fill = smoothstep(AA, -AA, d);
    float line = smoothstep(AA, -AA, abs(d) - 0.006);
    vec3 cc = mix(c, vec3(0.04), line);
    float a = max(fill, line);
    dst = vec4(mix(dst.rgb, cc, a), max(dst.a, a));
}

void wing(inout vec4 dst, vec2 lp, float side, float flap, vec2 shoulder, float size) {
    vec2 w = lp - vec2(side * shoulder.x, shoulder.y);
    w = rot(side * flap) * w;
    w.x *= side;
    w /= size;
    float d = sdEll(w - vec2(0.15, 0.05), vec2(0.16, 0.06));
    // feathers: scallops on the lower edge
    float sc = 0.012 * abs(sin(w.x * 42.0)) * smoothstep(0.06, 0.0, w.y - 0.02) * step(0.03, w.x);
    d = d + sc;
    vec3 c = mix(vec3(1.0), vec3(0.78, 0.8, 0.86), smoothstep(0.0, 0.3, w.x));
    paint(dst, d * size, c);
    float feather = smoothstep(0.004, 0.0, abs(fract(w.x * 14.0) - 0.5) / 14.0 - 0.0) * step(sdEll(w - vec2(0.15, 0.05), vec2(0.13, 0.04)), 0.0);
    dst.rgb = mix(dst.rgb, vec3(0.55, 0.57, 0.65), feather * 0.5 * step(0.04, w.x));
}

vec4 record(vec2 lp, float h, float t) {
    vec4 o = vec4(0.0);
    vec2 rp = lp * vec2(1.0, 1.25);
    float r = length(rp);
    float d = r - 0.22;
    float fill = smoothstep(AA, -AA, d);
    float a = atan(rp.y, rp.x);
    float spin = -t * 5.0 + h * 6.28;
    vec3 c = vec3(0.06) + 0.025 * sin(r * 380.0);
    c += vec3(0.7) * pow(abs(cos(a - spin)), 10.0) * smoothstep(0.085, 0.1, r) * 0.55;
    vec3 lab = pal(h * 3.1) * (1.0 + 0.8 * uAudio.w);
    float lb = smoothstep(0.08 + AA, 0.08 - AA, r);
    c = mix(c, lab * (0.85 + 0.15 * sin(a * 3.0 - spin * 3.0)), lb);
    c = mix(c, vec3(0.02), smoothstep(0.014, 0.01, r));
    float rim = smoothstep(AA, -AA, abs(d) - 0.004);
    c = mix(c, vec3(0.45), rim);
    o = vec4(c, max(fill, rim));
    return o;
}

vec4 cassette(vec2 lp, float h, float t) {
    vec4 o = vec4(0.0);
    vec3 body = mix(pal(h * 2.3), vec3(0.85), 0.35);
    paint(o, sdBox(lp, vec2(0.24, 0.15), 0.025), body);
    paint(o, sdBox(lp - vec2(0.0, 0.035), vec2(0.2, 0.085), 0.01), vec3(0.95, 0.92, 0.82));
    o.rgb = mix(o.rgb, pal(h * 2.3 + 0.5), step(abs(lp.y - 0.09), 0.012) * step(abs(lp.x), 0.19));
    paint(o, sdBox(lp - vec2(0.0, 0.02), vec2(0.12, 0.035), 0.03), vec3(0.12, 0.1, 0.1));
    for (int i = 0; i < 2; i++) {
        vec2 c = lp - vec2(i == 0 ? -0.075 : 0.075, 0.02);
        float rr = length(c);
        paint(o, rr - 0.028, vec3(0.92));
        float sp = abs(sin((atan(c.y, c.x) + t * 6.0) * 3.0));
        o.rgb = mix(o.rgb, vec3(0.25), step(rr, 0.022) * step(0.012, rr) * step(0.85, sp));
        o.rgb = mix(o.rgb, vec3(0.1), smoothstep(0.012, 0.009, rr));
    }
    paint(o, sdBox(lp - vec2(0.0, -0.115), vec2(0.15, 0.035), 0.01), body * 0.75);
    return o;
}

vec4 speaker(vec2 lp, float h, float t) {
    vec4 o = vec4(0.0);
    paint(o, sdBox(lp, vec2(0.17, 0.25), 0.02), mix(vec3(0.42, 0.26, 0.14), vec3(0.3, 0.3, 0.32), step(0.5, h)));
    float pump = 1.0 + 0.12 * uAudio.x;
    vec2 wc = lp - vec2(0.0, -0.07);
    float wr = length(wc);
    paint(o, wr - 0.125, vec3(0.75));
    vec3 cone = mix(vec3(0.05), vec3(0.28), smoothstep(0.0, 0.11 * pump, wr));
    o.rgb = mix(o.rgb, cone, smoothstep(0.11 + AA, 0.11 - AA, wr));
    o.rgb = mix(o.rgb, vec3(0.35) * (0.8 + 0.6 * uAudio.x), smoothstep(0.035 * pump + AA, 0.035 * pump - AA, wr));
    vec2 tc = lp - vec2(0.0, 0.15);
    paint(o, length(tc) - 0.05, vec3(0.7));
    o.rgb = mix(o.rgb, vec3(0.1), smoothstep(0.035, 0.03, length(tc)));
    return o;
}

vec4 discoball(vec2 lp, float h, float t) {
    vec4 o = vec4(0.0);
    float R = 0.21;
    float r = length(lp);
    vec2 sp = lp / R;
    float z = sqrt(max(1.0 - dot(sp, sp), 0.0));
    vec3 n = vec3(sp, z);
    float lon = atan(n.x, n.z) + t * 2.0 + h * 6.28;
    float lat = asin(clamp(n.y, -1.0, 1.0));
    vec2 tg = vec2(lon * 16.0 / 6.28318, lat * 10.0 / 3.14159);
    vec2 tc = floor(tg);
    vec2 tf = fract(tg);
    float th = h21(tc + h * 31.0);
    float lam = max(dot(n, normalize(vec3(-0.4, 0.6, 0.7))), 0.0);
    vec3 c = vec3(0.35 + 0.6 * th) * (0.35 + 0.75 * lam) * vec3(0.95, 0.97, 1.05);
    float sparkle = step(0.9 - 0.08 * uAudio.x, h21(tc + floor(t * 3.0 + th * 7.0)));
    c += pal(th * 4.0) * sparkle * (0.6 + 1.2 * uAudio.w) * z;
    float gap = smoothstep(0.0, 0.08, tf.x) * smoothstep(1.0, 0.92, tf.x) * smoothstep(0.0, 0.1, tf.y) * smoothstep(1.0, 0.9, tf.y);
    c *= mix(0.25, 1.0, gap);
    float d = r - R;
    float fill = smoothstep(AA, -AA, d);
    float line = smoothstep(AA, -AA, abs(d) - 0.005);
    c = mix(c, vec3(0.04), line);
    o = vec4(c, max(fill, line));
    return o;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec4 col = vec4(0.0);
    if (scene > 1.5) {
        // dim light spots thrown around by the balls
        for (int k = 0; k < 2; k++) {
            vec2 q = p * (5.0 + 3.0 * float(k)) + vec2(t * 0.6, -t * 0.3) * (1.0 + float(k));
            vec2 id = floor(q);
            vec2 f = fract(q) - 0.5 - (h22(id) - 0.5) * 0.6;
            col.rgb += pal(h21(id) * 3.0) * smoothstep(0.12, 0.0, length(f)) * 0.07 * (1.0 + uAudio.w);
        }
    }
    float dens = 0.2 + 0.55 * org;
    for (int k = 0; k < 3; k++) {
        float fk = float(k);
        float sc = 4.4 - 1.2 * fk;
        vec2 q = p * sc + vec2(1.0, 0.55) * t * (0.7 + 0.35 * fk) + fk * 13.7;
        vec2 id = floor(q);
        AA = fwidth(q.x) * 1.15;
        float h = h21(id + fk * 7.3);
        if (h21(id * 1.7 + fk) > dens) continue;
        vec2 lp = fract(q) - 0.5 - (h22(id + fk) - 0.5) * 0.18;
        lp *= 1.15;
        float flap = 0.5 * sin(t * 9.0 + h * 6.28) + 0.15;
        vec4 o = vec4(0.0);
        float kind;
        if (scene < 0.5) kind = h < 0.8 ? 0.0 : 1.0;
        else if (scene < 1.5) kind = h < 0.5 ? 1.0 : 2.0;
        else kind = 3.0;
        vec2 sh = kind == 0.0 ? vec2(0.19, 0.03) : (kind == 1.0 ? vec2(0.22, 0.05) : (kind == 2.0 ? vec2(0.15, 0.12) : vec2(0.17, 0.05)));
        float ws = kind == 3.0 ? 0.8 : 1.0;
        wing(o, lp, -1.0, flap, sh, ws);
        wing(o, lp, 1.0, flap, sh, ws);
        vec4 b;
        if (kind == 0.0) b = record(lp, h, t);
        else if (kind == 1.0) b = cassette(lp, h, t);
        else if (kind == 2.0) b = speaker(lp, h, t);
        else b = discoball(lp, h, t);
        o = vec4(mix(o.rgb, b.rgb, b.a), max(o.a, b.a));
        float dim = 0.45 + 0.275 * fk;
        col = vec4(mix(col.rgb, o.rgb * dim, o.a), max(col.a, o.a));
    }
    col.rgb *= 1.0 + 0.3 * uAudio.z;
    col.rgb = hueShift(col.rgb, uCtl.w * 6.28318);
    col.rgb = max(col.rgb, 0.0) * uCtl.x;
    fragColor = (vec4(col.rgb, col.a * uCtl.x));
}
