// Liquid / Crystal, reaction-diffusion pass 1 of 6 (Gray-Scott, from the TD rig's lq_rd.frag + lq_rd_seed.frag).
// Input 0 = last frame's state (pass 6), r = U, g = V. The TD rig re-seeded from a Python callback; here the plugin's
// age (uExtra.w = seconds since the visual or scene changed) does it: the first 0.1 s write the seed, and an empty
// target (first frame, resize) seeds too. The first 25 s grow at full speed ("warm-up") so there is always a pattern.
//   seed: scene 0 a few seed crystals, 1 a ring, 2 scattered dust; the random offset comes from the start time.
//   feed/kill per scene, drifted by Organic; dt = phase rate (uExtra.y), 1 while warming up; beats drop a seed of V.

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float seedV(vec2 uv, vec2 res, float sc, float r0) {
    vec2 p = (uv - 0.5) * vec2(res.x / res.y, 1.0);
    float v = 0.0;
    if (sc < 0.5) {
        for (int i = 0; i < 7; i++) {
            vec2 c = (vec2(h21(vec2(float(i) * 3.7 + r0, 1.3)), h21(vec2(5.1, float(i) * 7.3 + r0 * 1.7))) - 0.5) * vec2(1.5, 0.85);
            v = max(v, step(length(p - c), 0.02));
        }
    } else if (sc < 1.5) {
        v = step(abs(length(p) - 0.3), 0.012) * step(0.5, h21(floor(vec2(atan(p.y, p.x) * 12.0, r0))));
    } else {
        vec2 g = floor(uv * res / 6.0);
        v = step(0.985, h21(g + r0));
    }
    return v;
}

// One Gray-Scott step (9-point laplacian, wraps at the edges like TD's repeat extend). s = state at uv.
vec2 rdStep(vec2 uv, vec2 inj, float injAmt) {
    vec2 px = 1.0 / uTD2DInfos[0].res.zw;
    vec2 s = texture(sTD2DInputs[0], uv).rg;
    vec2 lap = -s
        + 0.2 * (texture(sTD2DInputs[0], fract(uv + vec2(px.x, 0.0))).rg + texture(sTD2DInputs[0], fract(uv - vec2(px.x, 0.0))).rg
               + texture(sTD2DInputs[0], fract(uv + vec2(0.0, px.y))).rg + texture(sTD2DInputs[0], fract(uv - vec2(0.0, px.y))).rg)
        + 0.05 * (texture(sTD2DInputs[0], fract(uv + px)).rg + texture(sTD2DInputs[0], fract(uv - px)).rg
                + texture(sTD2DInputs[0], fract(uv + vec2(px.x, -px.y))).rg + texture(sTD2DInputs[0], fract(uv + vec2(-px.x, px.y))).rg);
    int sc = int(mod(uExtra.x, 3.0));
    float o = uCtl.z - 0.3;
    float feed = (sc == 0 ? 0.0545 : sc == 1 ? 0.0367 : 0.078) - 0.006 * o;
    float kill = (sc == 0 ? 0.062 : sc == 1 ? 0.0649 : 0.061) - 0.0015 * o;
    float dt = min(1.0, uExtra.y + (uExtra.w < 25.0 ? 1.0 : 0.0));
    float u = s.x, v = s.y;
    float uvv = u * v * v;
    u += dt * (1.0 * lap.x - uvv + feed * (1.0 - u));
    v += dt * (0.5 * lap.y + uvv - (feed + kill) * v);
    vec2 d = (uv - inj) * vec2(uTD2DInfos[0].res.z / uTD2DInfos[0].res.w, 1.0);
    v += injAmt * smoothstep(0.012, 0.0, length(d));
    return vec2(clamp(u, 0.0, 1.0), clamp(v, 0.0, 1.0));
}

void main() {
    vec2 uv = i_uv;
    vec2 s = texture(sTD2DInputs[0], uv).rg;
    if (uExtra.w < 0.1 || (s.x < 0.001 && s.y < 0.001)) {
        vec2 res = uTDOutputInfo.res.zw;
        float r0 = fract(floor(uSeconds - uExtra.w) * 0.1373) * 100.0;
        fragColor = vec4(1.0, seedV(uv, res, mod(uExtra.x, 3.0), r0), 0.0, 1.0);
        return;
    }
    vec2 inj = fract(vec2(uTime.w * 0.618034, uTime.w * 0.377));
    float amt = clamp(uAudio.w * uExtra.z, 0.0, 1.0) * 0.6;
    fragColor = vec4(rdStep(uv, inj, amt), 0.0, 1.0);
}
