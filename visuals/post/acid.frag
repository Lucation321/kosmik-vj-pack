// Acid (ac_post): translated from the TouchDesigner rig (ac_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Acid theme post stage: keeps the colours, adds digital breakup with HIGH (Glitch).
// Input 0 = colour content from the ac_* generator.
//   uPost  = (glitch, time, beat, hue)      uLook = (active, pixel base, 0, 0)
// Glitch 0 = clean. Turning HIGH up: pixels grow into blocks, rows tear, RGB splits, the palette posterizes
// and blocks get hue-rotated. Output alpha = max(r, g, b) so black is transparent in Resolume.

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}

void main() {
    vec2 res = uTD2DInfos[0].res.zw;
    vec2 px = i_uv * res;
    float g = uPost.x, t = uPost.y, beat = uPost.z;

    float ps = max(1.0, floor(uLook.y + 30.0 * g * g));
    float frame = floor(t * 10.0);
    float rowH = max(ps * 3.0, 8.0);
    float row = floor(px.y / rowH);
    float hit = step(1.0 - g * (0.4 + 0.4 * beat), h21(vec2(row, frame)));
    px.x += hit * (h21(vec2(row, frame + 1.0)) - 0.5) * 240.0 * g;

    vec2 cell = (floor(px / ps) + 0.5) * ps;
    vec2 uv = cell / res;
    float split = (1.0 + 8.0 * hit) * g * max(ps, 3.0) / res.x;
    vec3 c = vec3(texture(sTD2DInputs[0], uv + vec2(split, 0.0)).r,
                  texture(sTD2DInputs[0], uv).g,
                  texture(sTD2DInputs[0], uv - vec2(split, 0.0)).b);

    // posterize + random block hue jumps as the glitch grows
    float lv = mix(256.0, 5.0, smoothstep(0.3, 1.0, g));
    c = floor(c * lv + 0.5) / lv;
    vec2 blk = floor(px / (ps * 6.0 + 24.0));
    float bh = step(1.0 - 0.35 * g * g, h21(blk + frame * 0.37));
    c = mix(c, clamp(hueShift(c, 2.1), 0.0, 1.0), bh);

    c *= uLook.x;
    c = clamp(c, 0.0, 1.0);
    fragColor = (vec4(c, max(c.r, max(c.g, c.b))));
}
