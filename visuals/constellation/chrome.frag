// Chrome: translated from the TouchDesigner rig (cn_chrome.frag) by tools/td2ffgl.py.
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

// Constellation / Chrome: the logo as a puffy 3D sticker with the lines engraved, tilting slowly in the light.
// Scene 0 chrome: mirror metal in a studio with moving softboxes, navy lines in the grooves.
// Scene 1 holo: holographic foil, colours shift with the angle, glitter flashes as it turns.
// Scene 2 bubblegum: soft inflated pink plastic with a glossy rim.
// LOW = how fast it tilts (0 = still), MID = how far it tilts, TEMPO: bass inflates it, beats nod it and sweep a
// glint across, highs sparkle the glitter.

float hgt(vec2 luv, float puff) {
    vec4 m = M(luv);
    return m.a * puff - m.r * 0.22;
}

vec3 studio(vec3 r, float t, float beat, float sc) {
    float y = r.y * 0.5 + 0.5;
    vec3 c = mix(vec3(0.1, 0.1, 0.14), vec3(0.9, 0.92, 1.0), smoothstep(0.15, 0.85, y));
    c *= 0.75 + 0.25 * smoothstep(0.48, 0.52, y);                  // horizon line
    float a = atan(r.x, r.z) + t * 0.25;
    float strips = smoothstep(0.7, 0.95, sin(a * 3.0)) * smoothstep(0.1, 0.5, y);
    c += vec3(1.6) * strips;
    c += vec3(0.35, 0.3, 0.45) * smoothstep(0.4, 0.0, y);           // coloured floor bounce
    c += vec3(1.0, 0.95, 0.9) * smoothstep(0.985, 1.0, dot(r, normalize(vec3(-0.4, 0.6, -0.7))));
    // glint sweep after a beat
    float g = smoothstep(0.08, 0.0, abs(r.x * 0.7 + r.y * 0.7 - (1.6 - 3.2 * beat)));
    c += vec3(1.5) * g * step(0.05, beat);
    if (sc > 1.5) c = mix(vec3(0.95, 0.8, 0.9), c, 0.35);
    return c;
}

void main() {
    vec2 p = P();
    float t = uTime.x, sc = sceneNo();
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;
    float org = uCtl.z, hue = uCtl.w * TAU;

    // tilted plane through the origin, camera on -z
    float tilt = 0.12 + 0.55 * org;
    float ax = tilt * 0.55 * sin(t * 0.8) + 0.1 * beat;
    float ay = tilt * 0.75 * sin(t * 0.6 + 1.3);
    mat3 Rx = mat3(1.0, 0.0, 0.0, 0.0, cos(ax), sin(ax), 0.0, -sin(ax), cos(ax));
    mat3 Ry = mat3(cos(ay), 0.0, -sin(ay), 0.0, 1.0, 0.0, sin(ay), 0.0, cos(ay));
    mat3 R = Ry * Rx;
    vec3 ro = vec3(0.0, 0.0, -2.0);
    vec3 rd = normalize(vec3(p * 1.0, 1.0));
    vec3 n0 = R * vec3(0.0, 0.0, -1.0);
    float den = dot(rd, n0);
    vec3 col = vec3(0.0);
    float a = 0.0;
    if (abs(den) > 1e-4) {
        float th = -dot(ro, n0) / den;
        vec3 hit = ro + rd * th;
        vec3 loc = transpose(R) * hit;
        float S = 0.86;
        vec2 luv = loc.xy / (2.0 * S) + 0.5;
        vec4 m = M(luv);
        if (m.g > 0.002) {
            float puff = sc > 1.5 ? 1.25 + 0.35 * low : 0.9 + 0.2 * low;
            float e = 1.5 / 1024.0;
            float hx = hgt(luv + vec2(e, 0.0), puff) - hgt(luv - vec2(e, 0.0), puff);
            float hy = hgt(luv + vec2(0.0, e), puff) - hgt(luv - vec2(0.0, e), puff);
            float k = sc > 1.5 ? 9.0 : 14.0;
            vec3 nl = normalize(vec3(-hx * k, -hy * k, -1.0));
            vec3 n = R * nl;
            vec3 rf = reflect(rd, n);
            float fres = pow(1.0 - max(0.0, dot(-rd, n)), 3.0);
            vec3 env = studio(rf, t, beat, sc);
            float groove = smoothstep(0.2, 0.8, m.r);
            if (sc < 0.5) {
                col = env * vec3(0.95, 0.97, 1.0);
                col = mix(col, NAVY * 0.6 + env * 0.15, groove);
            } else if (sc < 1.5) {
                float ang = dot(n, -rd);
                vec3 irid = pal(ang * 2.2 + luv.x * 1.3 - luv.y * 0.8 + t * 0.15);
                col = irid * (0.45 + 0.55 * env) + env * 0.25;
                vec2 gc = floor(luv * 220.0);
                float gl = step(0.93, h21(gc)) * pow(max(0.0, sin(dot(n, vec3(h22(gc) - 0.5, 0.3)) * 30.0 + t * 3.0)), 24.0);
                col += vec3(1.4) * gl * (0.6 + high);
                col = mix(col, NAVY * 0.7 + irid * 0.1, groove);
            } else {
                vec3 base = vec3(1.0, 0.45, 0.72);
                vec3 L = normalize(vec3(-0.5, 0.7, -0.6));
                float dif = 0.35 + 0.65 * max(0.0, dot(n, L));
                float spec = pow(max(0.0, dot(rf, L)), 40.0);
                col = base * dif + vec3(1.0) * spec * 0.9 + fres * vec3(1.0, 0.85, 0.95) * 0.5;
                col = mix(col, vec3(0.45, 0.05, 0.25), groove * 0.85);
            }
            col = hueShift(col, hue);
            a = smoothstep(0.0, 0.5, m.g);
            col *= a;
        }
    }
    col *= uCtl.x;
    fragColor = (vec4(col, a));
}
