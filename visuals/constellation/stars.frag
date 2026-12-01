// Stars: translated from the TouchDesigner rig (cn_stars.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Constellation theme: shared header, put in front of every cn_<clip>.frag by tools/cn_build.py.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Input 0 is always the logo data texture assets/constellation/maps.png (16 bit, mipmapped):
//   r = ink lines, g = die-cut sticker outline, b = draw order along the strokes (main strokes 0..0.78,
//   small stars and sparkles 0.8..1, 0 off the ink), a = soft height (a dome over the sticker).
// Logo space: luv 0..1 over the square file, y up. The two big stars sit around (0.42, 0.48) and (0.67, 0.44).

#define PI 3.14159265
#define TAU 6.2831853
const vec2 PIVOT = vec2(0.53, 0.47);      // between the two stars

float h11(float x) { return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
vec2 h22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
    float a = 0.5, s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s;
}
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 pal(float h) { return 0.5 + 0.5 * cos(TAU * (h + vec3(0.0, 0.33, 0.67))); }
// the container's colours: pink, yellow, cyan, lilac
vec3 cpal(float i) {
    float k = mod(floor(i), 4.0);
    return k < 0.5 ? vec3(1.0, 0.36, 0.68) : k < 1.5 ? vec3(1.0, 0.86, 0.18) : k < 2.5 ? vec3(0.32, 0.86, 0.96) : vec3(0.74, 0.62, 1.0);
}
const vec3 NAVY = vec3(0.14, 0.15, 0.23);

// screen point, y in -0.5..0.5, x scaled by the aspect
vec2 P() { return (i_uv - 0.5) * vec2(uTime.y, 1.0); }
float sceneNo() { return mod(floor(uExtra.x + 0.5), 3.0); }

vec4 M(vec2 luv) {
    if (any(lessThan(luv, vec2(0.0))) || any(greaterThan(luv, vec2(1.0)))) return vec4(0.0);
    return texture(sTD2DInputs[0], luv);
}
vec4 Mb(vec2 luv, float lod) {               // blurred maps (mip level), for glows
    if (any(lessThan(luv, vec2(-0.2))) || any(greaterThan(luv, vec2(1.2)))) return vec4(0.0);
    return textureLod(sTD2DInputs[0], luv, lod);
}
// draw order around a pixel next to the ink (b is 0 off the ink, so b / r = mean order of the nearby ink)
float orderNear(vec4 mb) { return mb.b / max(mb.r, 1e-3); }

// Constellation / Stars: the logo as a constellation of stars on the night sky. It can burst into a swirling
// galaxy and come back together (the "logo as material" idea from the backlog).
// Scene 0 star map: white-blue stars along the lines, faint constellation lines, a sparse sky around.
// Scene 1 nebula: golden stars in a pink / violet cloud shaped like the sticker.
// Scene 2 hyperspace: bursts and re-forms on its own (LOW = how fast), stars streak while they fly.
// MID = burst: 0..0.35 the logo, then the stars drift apart and swirl into a galaxy. Bass pushes them out a little,
// beats flash the big stars, highs make everything twinkle.

// stars live on a jittered grid in logo space (L = logo -0.5..0.5); the burst is a uniform scale K plus a swirl
// that depends on the distance from the middle, so it can be undone exactly for the cell search.
const float G = 1.0 / 115.0;

vec2 fwd(vec2 s, float K, float sw, float spin) {
    float r = length(s);
    return rot(spin + sw * r) * s * K;
}

void main() {
    vec2 p = P();
    float t = uTime.x, sc = sceneNo();
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;
    float org = uCtl.z, hue = uCtl.w * TAU;

    float S = 0.44;
    vec2 L = p / (2.0 * S);
    vec2 C = PIVOT - 0.5;                        // burst around the stars
    L -= C;

    float E = smoothstep(0.35, 1.0, org) + 0.12 * low;
    float dE = 0.0;
    if (sc > 1.5) {
        float ph = t * 0.35;
        float cyc = 0.5 - 0.5 * cos(ph * TAU);
        cyc = smoothstep(0.15, 0.85, cyc);
        dE = abs(sin(ph * TAU));
        E = max(E, cyc);
    }
    E = clamp(E, 0.0, 1.0);
    float K = 1.0 + 2.4 * E * E;
    float sw = 4.0 * E;
    float spin = t * 0.04;

    // undo the burst for this pixel: radius / K, angle minus swirl
    float rr = length(L) / K;
    float th = atan(L.y, L.x) - spin - sw * rr;
    vec2 s0 = rr * vec2(cos(th), sin(th));
    vec2 cell0 = floor(s0 / G);

    vec3 col = vec3(0.0);
    float cover = 0.0;
    for (int j = -2; j <= 2; j++) {
        for (int i = -2; i <= 2; i++) {
            vec2 cid = cell0 + vec2(float(i), float(j));
            vec2 hh = h22(cid);
            vec2 sp = (cid + 0.5 + (hh - 0.5) * 0.85) * G;           // star position in logo space (no burst)
            float ink = M(sp + C + 0.5).r;
            float r1 = h21(cid + 17.3);
            float onLogo = step(0.35, ink) * step(0.25, r1);
            float onSky = (1.0 - step(0.35, ink)) * step(0.982, r1);
            if (onLogo + onSky < 0.5) continue;
            float big = pow(h21(cid + 3.9), 6.0);                     // a few big ones
            vec2 sq = fwd(sp, K, sw, spin);
            // wander a little once the burst starts
            sq += (vec2(vnoise(cid * 0.37 + t * 0.6), vnoise(cid * 0.41 - t * 0.5)) - 0.5) * G * 3.0 * E;
            vec2 d = L - sq;
            float sz = G * (0.16 + 0.55 * big) * (onSky > 0.5 ? 0.7 : 1.0);
            if (sc > 1.5 && dE > 0.0) {                               // streak along the flight direction
                vec2 dir = normalize(sq + 1e-5);
                float along = dot(d, dir), across = dot(d, vec2(-dir.y, dir.x));
                d = vec2(along / (1.0 + 7.0 * dE * E), across);
            }
            float d2 = dot(d, d);
            float core = exp(-d2 / (sz * sz));
            float glare = 0.0;
            if (big > 0.15) {
                float a1 = exp(-abs(d.x) / (sz * 0.18)) * exp(-abs(d.y) / (sz * 3.2));
                float a2 = exp(-abs(d.y) / (sz * 0.18)) * exp(-abs(d.x) / (sz * 3.2));
                glare = (a1 + a2) * (0.6 + 0.8 * beat);
            }
            float tw = 0.55 + 0.45 * sin(t * (4.0 + 8.0 * h21(cid)) + r1 * 60.0 + high * 8.0);
            float br = (core * (0.7 + 0.6 * big) + glare) * tw * (onSky > 0.5 ? 0.45 : 1.0);
            vec3 sc0 = mix(vec3(0.75, 0.85, 1.0), vec3(1.0), big);
            vec3 sc1 = mix(vec3(1.0, 0.78, 0.35), vec3(1.0, 0.95, 0.8), big);
            vec3 sc2 = mix(vec3(0.4, 0.95, 1.0), vec3(1.0, 0.5, 0.95), h21(cid + 9.1));
            vec3 c = sc < 0.5 ? sc0 : (sc < 1.5 ? sc1 : sc2);
            col += c * br;
            cover = max(cover, core);
        }
    }

    // faint constellation lines: the drawing itself, fading as the stars leave
    vec2 luvL = s0 + C + 0.5;
    vec4 m = M(luvL);
    vec4 mb = Mb(luvL, 4.0);
    float lines = m.r * (1.0 - smoothstep(0.0, 0.35, E));
    if (sc < 0.5) {
        col += hueShift(vec3(0.45, 0.5, 1.0), 0.0) * lines * 0.22;
    } else if (sc < 1.5) {
        // nebula in the shape of the sticker, stretched along with the burst
        float neb = Mb(luvL, 6.0).g;
        float f = fbm(s0 * 6.0 + vec2(t * 0.05, -t * 0.03));
        vec3 nc = mix(vec3(0.45, 0.1, 0.55), vec3(1.0, 0.35, 0.6), f);
        col += nc * neb * (0.25 + 0.35 * f) * (1.0 - 0.5 * E) + vec3(1.0, 0.75, 0.4) * lines * 0.15;
    } else {
        col += vec3(0.3, 0.6, 1.0) * mb.r * 0.25 * (1.0 - E);
    }
    col = hueShift(col, hue) * uCtl.x;
    fragColor = (vec4(col, clamp(cover, 0.0, 1.0)));
}
