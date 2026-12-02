// Crowd, last pass (Kosmik FX): people on screen, 6 styles. Output is premultiplied.
// 0 = camera, 1 = mask (1 = person), 2 = mask blurred, 3 = trails (style Trails) or the logo (style Logo behind).
// uExtra.x = style   uMeters.z = Picture (how much of the camera stays)   uLook.x = Backdrop (black behind everything)
// uAudio / uCtl / uTime as in every Kosmik visual. Calm at rest: Speed 0 stands still, Glitch 0 is clean.
vec3 pal(float t) { return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; ++i) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
}
float maskAt(vec2 uv) { return texture(sTD2DInputs[1], uv).r; }
float edgeAt(vec2 uv, float px) {
    vec2 d = px / vec2(uTime.y, 1.0) / 1080.0;
    float gx = maskAt(uv + vec2(d.x, 0.0)) - maskAt(uv - vec2(d.x, 0.0));
    float gy = maskAt(uv + vec2(0.0, d.y)) - maskAt(uv - vec2(0.0, d.y));
    return clamp(length(vec2(gx, gy)), 0.0, 1.0);
}
void main() {
    float inten = uCtl.x, org = uCtl.z, hue = uCtl.w, t = uTime.x, g = uTime.z;
    float low = uAudio.x, mid = uAudio.y, high = uAudio.z, beat = uAudio.w;
    vec2 uv = i_uv;
    // glitch: rows slip sideways
    float row = floor(uv.y * 48.0), tick = floor(uPost.y * 12.0);
    uv.x += g * 0.12 * (hash(vec2(row, tick)) - 0.5) * step(1.0 - 0.6 * g, hash(vec2(tick, row + 3.0)));
    // organic: the body edge breathes (not for the trails, they already drift)
    uv += org * 0.012 * vec2(sin(uv.y * 17.0 + t * 2.0), cos(uv.x * 13.0 + t * 1.7));

    vec2 p = (uv - 0.5) * vec2(uTime.y, 1.0);
    float m = maskAt(uv), soft = texture(sTD2DInputs[2], uv).r;
    float e = edgeAt(uv, 2.5);
    vec4 cam = texture(sTD2DInputs[0], uv);
    int style = int(uExtra.x + 0.5);
    vec3 col = vec3(0.0);
    float solid = 0.0;                                  // how much this pixel covers what lies below

    if (style == 0) {                                   // Outline: neon tube around the people
        vec3 tint = pal(hue + 0.12 * p.y + 0.1 * t);
        float glow = 4.0 * soft * (1.0 - soft);
        col = tint * (e * 1.2 + pow(glow, 2.0) * (0.3 + 0.6 * beat)) + vec3(0.8) * e * e;
        col *= 0.75 + 0.5 * low;
    } else if (style == 1) {                            // Trails: outlines float away
        col = texture(sTD2DInputs[3], uv).rgb * (1.7 + 0.5 * beat) + vec3(0.9) * e * 0.6;
        col *= 1.0 - 0.75 * m;                          // the person stays dark in front of them
        solid = m * 0.9;
    } else if (style == 2) {                            // Logo behind: the people stand in front of the logo
        float size = 0.95 * (1.0 + 0.06 * beat + 0.04 * low);
        float a = 0.25 * t + org * 0.1 * sin(t);
        vec2 q = mat2(cos(a), -sin(a), sin(a), cos(a)) * p / size + 0.5;
        float inside = step(0.0, q.x) * step(q.x, 1.0) * step(0.0, q.y) * step(q.y, 1.0);
        vec4 l = texture(sTD2DInputs[3], q) * inside;
        vec3 tint = mix(vec3(1.0), pal(hue) * 1.1, smoothstep(0.0, 0.03, hue));
        vec3 logo = l.rgb * tint * l.a;
        float keep = 1.0 - m;
        float rim = clamp(4.0 * soft * (1.0 - soft), 0.0, 1.0) * m;
        col = logo * keep + tint * rim * (0.25 + 0.6 * beat) + tint * e * 0.5;
        solid = max(l.a * keep, m * 0.95);
    } else if (style == 3) {                            // Stars: a night sky inside the people
        vec3 sky = vec3(0.0);
        for (int i = 0; i < 3; ++i) {
            float fi = float(i);
            vec2 q = p * (9.0 + 7.0 * fi) + vec2(0.3 * t * (fi + 1.0), 5.7 * fi);
            vec2 id = floor(q), f = fract(q) - 0.5;
            vec2 o = 0.6 * (vec2(hash(id), hash(id + 9.1)) - 0.5);
            float tw = 0.6 + 0.4 * sin(6.28 * hash(id + 4.2) + t * 3.0) + high;
            sky += pal(hue + hash(id + 2.0) * 0.25) * tw * 0.012 / (dot(f - o, f - o) + 0.006) * step(0.45, hash(id + 1.3));
        }
        vec3 neb = pal(hue + 0.25 + 0.2 * fbm(p * 2.0 + 0.2 * t)) * pow(fbm(p * 3.0 - 0.15 * t), 2.0) * (0.7 + 0.8 * low);
        col = (min(sky, vec3(1.5)) * 0.8 + neb) * m + pal(hue) * e * (0.5 + beat);
        solid = m * 0.95;
    } else if (style == 4) {                            // Liquid: flowing metal inside the people
        vec2 q = p * 2.2;
        q += (0.6 + org) * vec2(fbm(q + 0.35 * t), fbm(q + 4.0 - 0.3 * t));
        float n = fbm(q * 1.5 + 0.2 * t);
        float bands = 0.5 + 0.5 * sin(n * 22.0 + 3.0 * t + 4.0 * low);
        vec3 metal = mix(vec3(0.04, 0.05, 0.08), pal(hue + 0.35 * n) * 1.1, bands * bands);
        metal += vec3(1.0) * pow(bands, 14.0) * (0.35 + 0.6 * mid);
        col = metal * m + pal(hue + 0.4) * e * (0.4 + beat);
        solid = m;
    } else {                                            // Rays: light streams out from behind the people
        vec2 c = vec2(0.5, 0.55), d = (uv - c) * (0.75 + 0.2 * low) / 28.0, s = uv;
        float r = 0.0, w = 1.0;
        for (int i = 0; i < 28; ++i) {
            s -= d;
            r += maskAt(s) * w;
            w *= 0.88;
        }
        r /= 8.1;
        float streak = 0.35 + 0.65 * noise(vec2(atan(p.y, p.x) * 14.0, t * 2.0));
        col = pal(hue + 0.08 * length(p) + 0.05 * t) * pow(r, 1.4) * streak * (1.5 + 0.9 * beat) * (1.0 - m);
        col += pal(hue) * e * 0.8;
        solid = m * 0.95;
    }
    col *= 0.3 + inten;
    float a = clamp(max(solid, max(col.r, max(col.g, col.b))), 0.0, 1.0);
    vec4 fx = vec4(min(col, vec3(1.0)), a);
    // Picture: the person from the camera, under the light and over the dark parts
    vec3 person = cam.a > 0.004 ? clamp(cam.rgb / cam.a, 0.0, 1.0) : vec3(0.0);
    float pm = m * uMeters.z;
    vec4 o = vec4(max(fx.rgb, person * pm), max(fx.a, pm));
    o.a = mix(o.a, 1.0, uLook.x);
    fragColor = o;
}
