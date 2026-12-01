// Echo: translated from the TouchDesigner rig (cn_echo.frag) by tools/td2ffgl.py.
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

// Constellation / Echo: the logo repeated into depth.
// Scene 0 droste: an endless zoom into the big star, where the next sticker waits in a window, and so on.
// Scene 1 line tunnel: only the glowing lines, white in front, fading through the colours into the distance.
// Scene 2 sticker bomb: a wall plastered with the sticker at random sizes, turns and colours, drifting slowly;
//   beats recolour a few of them.
// LOW = zoom / drift speed (0 = still), MID = twist between the copies / more stickers, TEMPO: beats kick the
// zoom, bass pumps the size.

void main() {
    vec2 p = P();
    float t = uTime.x, sc = sceneNo();
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;
    float org = uCtl.z, hue = uCtl.w * TAU;
    vec3 col = vec3(0.0);
    float a = 0.0;

    if (sc < 0.5) {
        // Droste zoom: every sticker has a window in its big star, and the next sticker sits in that window
        const vec2 SC = vec2(0.42, 0.48);                      // centre of the big star (logo space)
        const float Z = 0.17;                                  // size of the next sticker inside the window
        float fly = t * 0.22 + 0.1 * beat * beat;
        float f = fract(fly), base = floor(fly);
        float twist = 0.2 + 1.2 * org;
        float S0 = 0.46 * (1.0 + 0.04 * low);
        for (int i = 3; i >= 0; i--) {                          // inner first, outer stickers on top
            float fi = float(i);
            float id = base + fi;
            float size = S0 * pow(Z, fi - f);
            float ang = id * twist + t * 0.05;
            vec2 luv = SC + rot(ang) * p / (2.0 * size);
            vec4 m = M(luv);
            float hole = smoothstep(0.075, 0.095, length((luv - SC) * vec2(1.0, 1.05)));
            float al = smoothstep(0.1, 0.6, m.g) * hole;
            if (i == 0) al *= 1.0 - smoothstep(0.55, 1.0, f);   // the outermost one dissolves past the camera
            vec3 c = hueShift(cpal(id), hue);
            vec3 lc = mix(c * 0.25, NAVY, 0.6);
            vec3 layer = mix(c, lc, m.r) * (0.75 + 0.25 * hole);
            // the window's rim catches the light on the beat
            float rim = smoothstep(0.07, 0.085, length(luv - SC)) * (1.0 - smoothstep(0.085, 0.1, length(luv - SC)));
            layer += vec3(1.0) * rim * m.g * (0.3 + 0.7 * beat);
            col = mix(col, layer, al);
            a = max(a, al);
        }
    } else if (sc < 1.5) {
        // line tunnel: copies one behind the other, additive, so all of them stay visible
        const int N = 6;
        const float Z = 0.6;
        float fly = t * 0.32 + 0.12 * beat * beat;
        float f = fract(fly), base = floor(fly);
        float twist = 0.15 + 0.9 * org;
        for (int i = N - 1; i >= 0; i--) {
            float fi = float(i);
            float id = base - fi;
            float size = 0.3 * pow(1.0 / Z, f) * pow(Z, fi) * (1.0 + 0.05 * low);
            float ang = id * twist * 0.5 + t * 0.08;
            vec2 luv = PIVOT + rot(ang) * p / (2.0 * size);
            vec4 m = M(luv);
            float far = smoothstep(0.0, 2.5, float(N - 1) - fi + (1.0 - f));
            float near = 1.0 - smoothstep(0.5, 1.0, size);
            float w = far * near;
            vec3 c = mix(vec3(1.0), hueShift(cpal(id), hue), clamp(fi / 4.0, 0.0, 1.0));
            float glow = Mb(luv, 3.5).r;
            float br = (m.r + glow * 0.4) * w * pow(1.0 - fi / float(N + 1), 1.5) * (1.0 + 0.6 * beat * step(fi, 1.5));
            col += c * br;
            a = max(a, m.r * w);
        }
    } else {
        // sticker bomb: two stickers per cell, neighbours checked so big ones overlap cell borders
        float cellH = 0.36 - 0.12 * org;
        vec2 q = p + vec2(t * 0.06, t * 0.035);
        vec2 cell0 = floor(q / cellH);
        float bestZ = -1.0;
        float flip = uTime.w;
        for (int j = -1; j <= 1; j++) {
            for (int i = -1; i <= 1; i++) {
                for (int k = 0; k < 2; k++) {
                    vec2 cid = cell0 + vec2(float(i), float(j));
                    vec2 hh = h22(cid + float(k) * 13.7);
                    float z = h21(cid * 1.3 + float(k) * 7.1);
                    vec2 c = (cid + 0.5 + (hh - 0.5) * 0.8) * cellH;
                    float sz = cellH * (0.75 + 0.6 * h21(cid + float(k) * 3.3)) * (1.0 + 0.04 * low);
                    float ang = (h21(cid + float(k) * 5.9) - 0.5) * 2.4;
                    vec2 luv = rot(ang) * (q - c) / sz + 0.5;
                    vec4 m = M(luv);
                    float al = smoothstep(0.1, 0.6, m.g);
                    if (al > 0.01 && z > bestZ) {
                        float ci = floor(h21(cid + float(k) * 2.2) * 5.0);
                        // a few stickers change colour on every beat
                        ci += step(0.85, h21(cid + vec2(flip, float(k)))) * flip;
                        vec3 sc0 = ci < 4.0 ? cpal(ci) : vec3(1.0);
                        sc0 = hueShift(sc0, hue);
                        vec3 layer = mix(sc0, NAVY, m.r);
                        // a hint of the edge shadow
                        layer *= 0.85 + 0.15 * smoothstep(0.6, 1.0, m.g);
                        col = mix(col, layer, al);
                        a = max(a, al);
                        bestZ = z;
                    }
                }
            }
        }
    }
    col *= uCtl.x;
    fragColor = (vec4(col, a));
}
