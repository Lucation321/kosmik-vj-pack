// Crowd, pass 1: the mask (1 = person). 0 = camera, 1 = last mask, 2 = learned room (background.frag).
// uExtra.y: 0 = the picture's transparency (Arena's Background Removal), 1 = bright parts, 2 = what moves.
void main() {
    vec4 c = texture(sTD2DInputs[0], i_uv);
    float v = c.a;
    if (uExtra.y > 1.5) {
        vec3 d = abs(c.rgb - texture(sTD2DInputs[2], i_uv).rgb);
        v = max(d.r, max(d.g, d.b)) * 2.0;
    } else if (uExtra.y > 0.5) {
        v = dot(c.rgb, vec3(0.299, 0.587, 0.114));
    }
    float soft = 0.01 + 0.3 * uMeters.y;
    v = smoothstep(uMeters.x - soft, uMeters.x + soft, v);
    float last = texture(sTD2DInputs[1], i_uv).r;       // a little smoothing over time: less flicker at the edges
    float follow = uExtra.w < 0.2 ? 1.0 : 1.0 - exp(-uMeters.w * mix(90.0, 12.0, uMeters.y));
    fragColor = vec4(mix(last, v, follow), 0.0, 0.0, 1.0);
}
