// Oil: translated from the TouchDesigner rig (lq_oil.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid / Oil: thin films and liquid-metal surfaces seen from above.
//   input 0 = studio HDRI, input 1 = constellation logo (blurred, for scene 2)
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, rate, 0, 0)
// At rest a still surface. LOW = flow, MID = viscosity / wave height / how much the film churns,
// beats drop ripples. FILTER: 0 = almost silver (pale interference colours), up = saturated, rotated colours.
// Scenes: 0 oil on water (thin-film interference), 1 mercury pool with ripples, 2 the constellation logo as liquid chrome.

float gT, gOrg;

vec3 env(vec3 d, float lod) {
    vec2 uv = vec2(atan(d.z, d.x) / 6.28318 + 0.5, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / 3.14159);
    vec3 e = textureLod(sTD2DInputs[0], uv, lod).rgb;   // HDRI stored as x / (1 + x) (tools/make_hdri_png.py)
    return e / max(1.0 - e, vec3(0.004));
}
vec3 tint(float h) { return 0.5 + 0.5 * cos(6.28318 * (h + vec3(0.0, 0.33, 0.67))); }
float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vnoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; }
    return s;
}
// thin-film interference: approximate colour of light reflected by a film of optical thickness d (in ~wavelengths)
vec3 film(float d) {
    vec3 lam = vec3(1.0, 0.82, 0.68);                               // r, g, b wavelengths (relative)
    return 0.5 + 0.5 * cos(6.28318 * (2.0 * d / lam));
}

// ripples from drops (positions/times hashed per drop), plus a slow swell
float ripples(vec2 p) {
    float h = (fbm(p * 1.3 + gT * 0.05) - 0.5) * 0.05 * (0.4 + gOrg);
    for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float per = 3.0 + fi;
        float k = floor((gT + fi * 0.77) / per);
        float age = fract((gT + fi * 0.77) / per) * per;
        vec2 c = (vec2(h21(vec2(k, fi)), h21(vec2(fi, k + 3.0))) - 0.5) * vec2(1.6, 0.9);
        float r = length(p - c);
        float w = r - age * 0.35;
        h += 0.03 * (0.3 + gOrg) * sin(w * 38.0) * exp(-w * w * 60.0) * exp(-age * 0.45);
    }
    float bt = uAudio.w;
    float rb = length(p - vec2(0.0, 0.0));
    h += 0.02 * bt * sin(rb * 45.0 - uTime.w * 2.0) * exp(-rb * 2.0);
    return h;
}

vec3 chrome(vec2 q, float hgt, vec2 grad, float depth) {
    vec3 n = normalize(vec3(-grad * depth, 1.0));
    vec3 rd = normalize(vec3(q * 0.55, -1.0));
    vec3 r = reflect(rd, n);
    r = vec3(r.x, -r.z, r.y);
    r.yz = mat2(cos(1.15), -sin(1.15), sin(1.15), cos(1.15)) * r.yz;   // aim "straight down" at the lit studio wall
    float a = 0.9 + gT * 0.03;
    r.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * r.xz;
    return env(r, 0.3);
}

// The shared logo (1024x1024, white on transparent), 0.78 of the height, centred; mip 2.5 stands in for TD's blur TOP.
vec3 logoTex(vec2 uv) {
    vec2 t = (uv - 0.5) * vec2(uTime.y, 1.0) / 0.78 + 0.5;
    if (any(lessThan(t, vec2(0.0))) || any(greaterThan(t, vec2(1.0)))) return vec3(0.0);
    vec4 c = textureLod(sTD2DInputs[1], t, 2.5);
    return c.rgb * c.a;
}

void main() {
    float sc = mod(uExtra.x, 3.0);
    gT = uTime.x;
    gOrg = uCtl.z;
    float hue = uCtl.w;
    vec2 q = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec3 col;
    float sat = 0.16 + 0.84 * clamp(hue * 4.0, 0.0, 1.0);

    if (sc < 0.5) {
        // oil slick: domain-warped thickness field, dark water underneath
        vec2 p = q * 2.2;
        vec2 w = vec2(fbm(p + gT * 0.04), fbm(p + 5.2 - gT * 0.03));
        float th = fbm(p + (1.5 + 3.0 * gOrg) * w + 0.03 * gT);
        float d = th * (1.6 + 1.2 * gOrg) + 0.15 * uAudio.x;
        vec3 f = film(d + hue * 0.7);
        float l = dot(f, vec3(0.333));
        f = mix(vec3(l), f, sat);
        float cover = smoothstep(0.44, 0.52, th + 0.1 * gOrg);
        // the film's own relief catches the studio lights (silver sheen), colours stay pale until FILTER
        float e = 0.01;
        vec2 grad = vec2(fbm(p + vec2(e, 0.0) + (1.5 + 3.0 * gOrg) * w) - th, fbm(p + vec2(0.0, e) + (1.5 + 3.0 * gOrg) * w) - th) / e;
        vec3 sheen = vec3(dot(chrome(q, th, grad * 0.06, 1.0), vec3(0.333)));
        col = mix(vec3(0.01), sheen * 0.9 * f * 1.6, 0.08 + 0.92 * cover);
        col += sheen * 0.12 * cover;
    } else {
        float e = 1.0 / 540.0;
        float h0 = ripples(q), hx = ripples(q + vec2(e, 0.0)), hy = ripples(q + vec2(0.0, e));
        vec2 grad = vec2(hx - h0, hy - h0) / e;
        if (sc < 1.5) {
            col = chrome(q, h0, grad, 1.0) * 0.9;
            float c = clamp(length(grad) * 0.6, 0.0, 1.0);
            col += film(c * 1.2 + hue) * c * 0.25 * sat;
        } else {
            // the logo floats as a chrome relief in a dark pool; ripples bend it
            vec2 luv = i_uv + grad * 0.012 * (0.4 + gOrg);
            float L = smoothstep(0.02, 0.35, dot(logoTex(luv).rgb, vec3(0.333)));
            float pl = 1.0 / 640.0;
            float Lx = dot(logoTex(luv + vec2(pl, 0.0)).rgb - logoTex(luv - vec2(pl, 0.0)).rgb, vec3(0.333));
            float Ly = dot(logoTex(luv + vec2(0.0, pl)).rgb - logoTex(luv - vec2(0.0, pl)).rgb, vec3(0.333));
            vec2 lg = vec2(Lx, Ly) * 12.0 + grad;
            vec3 metal = chrome(q, L, lg, 1.2);
            vec3 pool = chrome(q, h0, grad, 1.0) * 0.12;
            float m = smoothstep(0.1, 0.6, L);
            col = mix(pool, metal, m);
            col += film(L * 1.5 + hue) * m * (1.0 - m) * 4.0 * 0.3 * sat;   // oily sheen on the logo's flanks
        }
    }
    col = col / (1.0 + col * 0.4);
    float ta2 = clamp(hue * 4.0, 0.0, 1.0);
    if (sc > 0.5) col = mix(col, col * tint(hue) * 1.7, ta2 * 0.8);
    col *= (0.92 + 0.25 * uAudio.z) * uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
