// Liquid (lq_post): translated from the TouchDesigner rig (lq_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Liquid theme post stage: digital breakup with HIGH (Glitch), plus the 960x540 -> 1280x720 upscale.
// Input 0 = content from the lq_* generator.
//   uPost  = (glitch, time, beat, hue)      uLook = (active, pixel base, 0, 0)
// Glitch 0 = clean. Turning HIGH up: rows smear sideways like dragged liquid, pixels grow into blocks,
// RGB splits, blocks invert into negative chrome. Output alpha = max(r, g, b) so black is transparent in Resolume.

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 res = uTDOutputInfo.res.zw;
    vec2 px = i_uv * res;
    float g = uPost.x, t = uPost.y, beat = uPost.z;

    float ps = max(1.0, floor(uLook.y + 26.0 * g * g));
    float frame = floor(t * 10.0);
    float rowH = max(ps * 3.0, 6.0);
    float row = floor(px.y / rowH);
    float hit = step(1.0 - g * (0.35 + 0.45 * beat), h21(vec2(row, frame)));
    // liquid smear: displaced rows bend with a sine instead of a hard shift
    px.x += hit * (h21(vec2(row, frame + 1.0)) - 0.5) * 260.0 * g * (0.6 + 0.4 * sin(px.y * 0.05 + t * 3.0));

    vec2 cell = (floor(px / ps) + 0.5) * ps;
    vec2 uv = cell / res;
    float split = (1.0 + 7.0 * hit) * g * max(ps, 3.0) / res.x;
    vec3 c = vec3(texture(sTD2DInputs[0], uv + vec2(split, 0.0)).r,
                  texture(sTD2DInputs[0], uv).g,
                  texture(sTD2DInputs[0], uv - vec2(split, 0.0)).b);

    vec2 blk = floor(px / (ps * 6.0 + 20.0));
    float inv = step(1.0 - 0.18 * g * g, h21(blk + frame * 0.37));
    c = mix(c, (1.0 - c) * step(0.04, max(c.r, max(c.g, c.b))), inv);   // negative chrome, background stays black

    c *= uLook.x;
    c = clamp(c, 0.0, 1.0);
    fragColor = (vec4(c, max(c.r, max(c.g, c.b))));
}
