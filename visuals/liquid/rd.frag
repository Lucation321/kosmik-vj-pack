// Liquid / Crystal, reaction-diffusion passes 2-6 (Gray-Scott, from the TD rig's lq_rd.frag; see rd_first.frag).
// Input 0 = the previous pass (r = U, g = V).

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
    fragColor = vec4(rdStep(i_uv, vec2(-9.0), 0.0), 0.0, 1.0);
}
