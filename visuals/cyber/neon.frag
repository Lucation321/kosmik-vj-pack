// Neon: translated from the TouchDesigner rig (cy_neon.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber / Neon: a glowing neon sign on a dark brick wall, with a wet floor reflection and hologram flicker.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// Inputs: 0 = texts (R = sign in Monoton or the neon logo, G = sub line in Orbitron), 1 = their half-res blur (glow).
// At rest the sign just glows. LOW lets it hover, the scanlines roll and tubes drop out now and then, MID
// brings up the brick wall, the haze glow and hologram lines. Beats flash the tubes, the bass feeds the glow.
// Scenes (text set in the Text TOPs): 0 the constellation logo in neon tubes / OPEN ALL NIGHT, 1 NO SIGNAL / CHANNEL 07,
//   2 AFTER HOURS / LEVEL 88. (input 0's R = the switch sign_src: logo_neon.png in scene 0, the sign text otherwise)

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1, 0)), u.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), u.x), u.y);
}

const vec3 MAG = vec3(1.0, 0.1, 0.65);
const vec3 CYA = vec3(0.05, 0.85, 1.0);
const vec3 ORA = vec3(1.0, 0.48, 0.08);

vec3 sampleSign(vec2 uv, vec3 c1, vec3 c2, float on, float glowAmt) {
    vec2 mm = texture(sTD2DInputs[0], uv).rg;
    vec2 gg = texture(sTD2DInputs[1], uv).rg;
    float m = mm.x, g = gg.x, m2 = mm.y, g2 = gg.y;
    vec3 tube = mix(c1, vec3(1.0, 0.92, 0.97), smoothstep(0.55, 1.0, m)) * m;
    vec3 tube2 = mix(c2, vec3(0.9, 1.0, 1.0), smoothstep(0.55, 1.0, m2)) * m2;
    return (tube * 1.1 + c1 * g * glowAmt) * on + tube2 * 0.9 + c2 * g2 * glowAmt * 0.8;
}

void main() {
    float scene = mod(uExtra.x, 3.0);
    float t = uTime.x, org = uCtl.z, spd = uCtl.y;
    float aspect = uTime.y;
    vec3 c1 = scene < 0.5 ? MAG : (scene < 1.5 ? CYA : ORA);
    vec3 c2 = scene < 0.5 ? CYA : (scene < 1.5 ? ORA : MAG);
    float holo = 0.25 + 0.75 * org;

    vec2 uv = i_uv;
    uv.y += 0.006 * sin(t * 1.3);
    // hologram row jitter on beats
    float row = floor(uv.y * 90.0);
    uv.x += (h21(vec2(row, floor(t * 20.0))) - 0.5) * 0.012 * uAudio.w * holo;

    // tube dropouts: a letter column now and then (more with speed and highs)
    float seg = floor(uv.x * 9.0);
    float fl = h21(vec2(seg, floor(t * 5.0)));
    float on = 1.0 - 0.85 * step(1.0 - 0.03 - 0.12 * spd - 0.1 * uAudio.z, fl);
    on *= 0.85 + 0.35 * uAudio.w;

    float glowAmt = 0.9 + 0.9 * org + 0.8 * uAudio.x;
    vec3 sign = sampleSign(uv, c1, c2, on, glowAmt);
    vec2 gs = texture(sTD2DInputs[1], uv).rg;
    float glowSum = gs.x + gs.y * 0.6;

    // brick wall lit by the sign
    vec2 bp = i_uv * vec2(aspect, 1.0) * vec2(9.0, 22.0);
    bp.x += 0.5 * mod(floor(bp.y), 2.0);
    vec2 bf = fract(bp);
    float mortar = smoothstep(0.0, 0.06, bf.x) * smoothstep(1.0, 0.94, bf.x) * smoothstep(0.0, 0.1, bf.y) * smoothstep(1.0, 0.9, bf.y);
    float brick = (0.6 + 0.4 * h21(floor(bp))) * (0.75 + 0.25 * noise(i_uv * 80.0)) * mortar;
    vec2 wl = texture(sTD2DInputs[1], i_uv * 0.6 + 0.2).rg;
    vec3 wallLight = c1 * wl.x + c2 * wl.y * 0.6;
    vec3 wall = (vec3(0.015, 0.01, 0.02) + wallLight * 0.9) * brick * (0.2 + 1.2 * org);

    float floorY = 0.2;
    vec3 col = wall + sign;
    if (vUV.y < floorY) {
        // wet floor: mirrored, rippled, dimmed reflection
        float dy = floorY - vUV.y;
        vec2 ruv = vec2(vUV.x + 0.004 * sin(vUV.y * 140.0 + t * 6.0) * (0.5 + org), floorY + dy * 1.3);
        vec3 refl = sampleSign(ruv, c1, c2, on, glowAmt);
        col = vec3(0.01, 0.008, 0.015) + refl * 0.35 * exp(-dy * 9.0) * (0.6 + 0.5 * noise(vec2(vUV.x * 200.0, vUV.y * 20.0)));
        col += mix(c1, c2, 0.5) * 0.02;
    }
    // haze around the sign
    col += c1 * glowSum * 0.12 * org;

    // hologram scanlines rolling with the phase
    col *= 1.0 - holo * 0.22 * (0.5 + 0.5 * sin(vUV.y * 240.0 - t * 30.0));

    col *= 0.92 + 0.2 * uAudio.z;
    col = hueShift(col, uCtl.w * 6.28318);
    col *= uCtl.x;
    fragColor = (vec4(clamp(col, 0.0, 1.0), 1.0));
}
