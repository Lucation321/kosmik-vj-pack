// Rings: translated from the TouchDesigner rig (cy_rings.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / Rings: a tunnel of neon rings with a wireframe skin, Tron-style square tunnel, or a HUD scan.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// At rest you hang still inside the tunnel. LOW flies forward and lets the centre drift, MID adds rings,
// wireframe lines and fog glow. The bass pulses the rings, beats light one ring white.
// Scenes: 0 round neon rings, 1 square light-grid tunnel with two light cycles on the floor, 2 hexagons + HUD.

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h11(float x) { return fract(sin(x * 127.1) * 43758.5453); }

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);

float hexd(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
float aa(float d, float w) { float fw = fwidth(d) + 1e-5; return 1.0 - smoothstep(w, w + 1.5 * fw, abs(d)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z;
    vec2 p = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    vec2 c = 0.07 * vec2(sin(t * 0.37), cos(t * 0.29));
    vec2 q = p - c;

    float r = scene < 0.5 ? length(q) : (scene < 1.5 ? max(abs(q.x), abs(q.y)) : hexd(q));
    r = max(r, 1e-3);
    float z = 0.25 / r;
    float zz = z + t * 1.5;
    float spacing = 0.7 - 0.35 * org;
    float rf = zz / spacing;
    float n = floor(rf + 0.5);
    float fog = exp(-z * 0.18);
    float drf = abs(fract(rf + 0.5) - 0.5);
    float ds = drf * spacing * r * r / 0.25;          // distance to the ring in screen units
    float wpx = 0.0012 + 0.006 * r * (1.0 + 1.5 * uAudio.x);
    float ring = 1.0 - smoothstep(wpx, wpx + 1.5 * fwidth(ds) + 1e-5, ds);
    float idx = mod(n, 3.0);
    vec3 rc = idx < 1.0 ? MAG : (idx < 2.0 ? CYA : ORA);
    if (scene > 0.5 && scene < 1.5) rc = mod(n, 2.0) < 1.0 ? CYA : CYA * 0.7 + ORA * 0.3;
    // the ring nearest the beat count flashes white
    float flash = step(0.5, uAudio.w) * step(abs(mod(n, 8.0) - mod(floor(uTime.w), 8.0)), 0.1);
    rc = mix(rc, vec3(1.0), flash * 0.7);

    vec3 col = rc * ring * (0.25 + 1.1 * fog) * (1.0 + 0.6 * uAudio.x);
    col += rc * exp(-ds * 120.0) * 0.25 * fog * (0.5 + org);

    // wireframe skin: lines along the tunnel
    float a = atan(q.y, q.x) / 6.28318;
    float segs = floor(8.0 + 16.0 * org);
    float dw = abs(fract(a * segs + 0.5) - 0.5) * 6.28318 * r / segs;
    float wire = 1.0 - smoothstep(0.0008, 0.0008 + 1.5 * fwidth(dw), dw);
    col += mix(MAG, CYA, 0.5) * wire * 0.3 * (0.3 + fog) * smoothstep(0.0, 0.25, org + 0.1);

    if (scene > 0.5 && scene < 1.5) {
        // floor grid + two light cycles leaving trails
        if (q.y < -abs(q.x) * 0.0 && abs(q.y) > abs(q.x)) {
            float fx = q.x / abs(q.y);
            float gl = aa(fract(fx * 4.0 + 0.5) - 0.5, 0.03);
            col += CYA * gl * 0.4 * fog;
            for (int k = 0; k < 2; k++) {
                float fk = float(k);
                float lane = (fk - 0.5) * 0.5 + 0.2 * sin(t * 0.7 + fk * 2.0) * 0.0;
                float head = t * 1.5 + 3.0 + fk * 1.5;
                float tr = aa(fx - lane, 0.012) * smoothstep(head - 6.0, head, zz) * step(zz, head);
                col += (k == 0 ? CYA : ORA) * tr * 1.4 * fog;
            }
        }
    }

    // vanishing glow
    col += mix(MAG, CYA, 0.5 + 0.5 * sin(t * 0.2)) * exp(-r * 18.0) * 0.6 * (0.6 + org);

    if (scene > 1.5) {
        // HUD: reticle, rotating ticks, radar sweep, corner brackets
        float pr = length(p);
        float pa = atan(p.y, p.x);
        float hud = aa(pr - 0.33, 0.0015) * step(0.12, abs(fract(pa / 6.28318 * 4.0 + 0.125) - 0.5));
        hud += aa(pr - 0.36, 0.0012) * aa(fract((pa / 6.28318 - t * 0.02) * 72.0 + 0.5) - 0.5, 0.08) * 1.5;
        float sw = fract((pa / 6.28318) - t * 0.15);
        hud += smoothstep(0.92, 1.0, sw) * step(pr, 0.33) * 0.35;
        vec2 cb = abs(p) - vec2(0.62, 0.38);
        hud += (aa(cb.x, 0.0015) * step(abs(cb.y + 0.03), 0.03) + aa(cb.y, 0.0015) * step(abs(cb.x + 0.03), 0.03)) * step(-0.07, min(cb.x, cb.y));
        hud += aa(p.y, 0.0008) * step(0.36, abs(p.x)) * step(abs(p.x), 0.5) * 0.7;
        col += CYA * hud * (0.8 + 0.4 * uAudio.y);
    }

    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
