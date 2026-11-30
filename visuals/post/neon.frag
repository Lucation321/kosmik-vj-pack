// Neon (cy_post): translated from the TouchDesigner rig (cy_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Cyber theme post stage: keeps the colours, adds digital / CRT breakup with HIGH (Glitch).
// Input 0 = colour content from the cy_* generator.
//   uPost  = (glitch, time, beat, hue)      uLook = (active, pixel base, 0, 0)
// Glitch 0 = clean picture with very faint scanlines. Turning HIGH up: radial chromatic aberration, heavier CRT
// scanlines, a rolling VHS tracking band, pixel blocks, torn rows and blocks that swap magenta and cyan.
// Output alpha = max(r, g, b) so black is transparent in Resolume.

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 res = uTD2DInfos[0].res.zw;
    vec2 px = i_uv * res;
    float g = uPost.x, t = uPost.y, beat = uPost.z;

    // rolling tracking band (only with glitch)
    float band = fract(t * 0.13) * 1.4 - 0.2;
    float inBand = smoothstep(0.06, 0.0, abs(vUV.y - band)) * smoothstep(0.25, 0.6, g);
    px.x += inBand * (h21(vec2(floor(px.y / 2.0), floor(t * 30.0))) - 0.5) * 60.0;

    float ps = max(1.0, floor(uLook.y + 24.0 * g * g));
    float frame = floor(t * 10.0);
    float rowH = max(ps * 3.0, 8.0);
    float row = floor(px.y / rowH);
    float hit = step(1.0 - g * (0.35 + 0.4 * beat), h21(vec2(row, frame)));
    px.x += hit * (h21(vec2(row, frame + 1.0)) - 0.5) * 200.0 * g;

    vec2 cell = (floor(px / ps) + 0.5) * ps;
    vec2 uv = cell / res;
    vec2 dir = uv - 0.5;
    vec2 ca = dir * (0.018 * g + 0.004 * g * beat) + vec2((1.0 + 6.0 * hit) * g * max(ps, 2.0) / res.x, 0.0);
    vec3 c = vec3(texture(sTD2DInputs[0], uv + ca).r,
                  texture(sTD2DInputs[0], uv).g,
                  texture(sTD2DInputs[0], uv - ca).b);

    // blocks that swap the neon pair (magenta <-> cyan)
    vec2 blk = floor(px / (ps * 8.0 + 32.0));
    float bs = step(1.0 - 0.3 * g * g, h21(blk + frame * 0.37));
    c = mix(c, c.bgr, bs);

    // CRT scanlines: barely there at rest, strong with glitch
    float sl = 0.5 + 0.5 * cos(vUV.y * res.y * 3.14159);
    c *= 1.0 - (0.04 + 0.35 * g) * sl;
    c += inBand * 0.08;

    c *= uLook.x;
    c = clamp(c, 0.0, 1.0);
    fragColor = (vec4(c, max(c.r, max(c.g, c.b))));
}
