// Crowd, pass 4: outlines that drift away from the people. 0 = mask, 1 = last frame of this pass.
vec3 pal(float t) { return 0.5 + 0.5 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + t)); }
void main() {
    float dt = uMeters.w, speed = uCtl.y, org = uCtl.z;
    vec2 q = i_uv - vec2(0.5, 0.35);
    float grow = dt * (0.05 + 0.5 * speed) * (1.0 + uAudio.w);
    q *= 1.0 - grow;
    q += org * dt * 0.08 * vec2(sin(i_uv.y * 9.0 + uTime.x * 2.0), cos(i_uv.x * 7.0 + uTime.x * 1.6));
    vec3 old = texture(sTD2DInputs[1], q + vec2(0.5, 0.35)).rgb * exp(-dt * (1.6 - 1.1 * org));
    vec2 px = 2.0 * uTDOutputInfo.res.xy;
    float m = texture(sTD2DInputs[0], i_uv).r;
    float n = texture(sTD2DInputs[0], i_uv + vec2(px.x, 0.0)).r + texture(sTD2DInputs[0], i_uv - vec2(px.x, 0.0)).r
            + texture(sTD2DInputs[0], i_uv + vec2(0.0, px.y)).r + texture(sTD2DInputs[0], i_uv - vec2(0.0, px.y)).r;
    float e = smoothstep(0.02, 0.3, abs(m - n * 0.25));
    vec3 c = pal(uCtl.w + uTime.x * 0.15 + 0.2 * i_uv.y) * e;
    // a new line about twice a second and on every beat, so the lines stay apart; in between the old ones just float on
    c *= max(smoothstep(0.25, 0.0, fract(uPost.y * 2.0)), uAudio.w);
    fragColor = vec4(uExtra.w < 0.2 ? c : max(old, c), 1.0);
}
