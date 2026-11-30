// Tape (rg_post): translated from the TouchDesigner rig (rg_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Retro theme post stage: HIGH (Glitch) = old-computer breakup.
// Input 0 = content from the rg_* generator.
//   uPost = (glitch, time, beat, 0)      uLook = (active, opaque, hue, 0)  (hue only for feedback clips: rg_mosh)
// Glitch 0 = clean. Turning HIGH up: rows tear sideways, blocks repeat (stuck video memory), RGB splits,
// colours crush to a 16-colour palette and short "pixel sort" streaks run down from bright pixels.
// Output alpha = max(r, g, b) so black is transparent in Resolume, or 1 when uLook.y = 1 (desktop scenes).

float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

// 16-colour palette, chosen for this theme (CGA-ish but not a copy of any real table)
vec3 pal16(int i) {
    const vec3 P[16] = vec3[16](
        vec3(0.0), vec3(0.0, 0.0, 0.66), vec3(0.0, 0.66, 0.0), vec3(0.0, 0.66, 0.66),
        vec3(0.66, 0.0, 0.0), vec3(0.66, 0.0, 0.66), vec3(0.66, 0.4, 0.0), vec3(0.7),
        vec3(0.35), vec3(0.35, 0.35, 1.0), vec3(0.35, 1.0, 0.35), vec3(0.35, 1.0, 1.0),
        vec3(1.0, 0.35, 0.35), vec3(1.0, 0.35, 1.0), vec3(1.0, 1.0, 0.35), vec3(1.0));
    return P[i];
}
vec3 hueShift(vec3 c, float a) {
    const vec3 k = vec3(0.57735);
    float ca = cos(a);
    return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca);
}
vec3 nearest16(vec3 c) {
    float bd = 9.0; vec3 b = c;
    for (int i = 0; i < 16; i++) { vec3 d = pal16(i) - c; float e = dot(d, d); if (e < bd) { bd = e; b = pal16(i); } }
    return b;
}

void main() {
    vec2 res = uTD2DInfos[0].res.zw;
    vec2 px = i_uv * res;
    float g = uPost.x, beat = uPost.z;
    float frame = floor(uPost.y * 12.0);

    if (g > 0.001) {
        // torn rows
        float rowH = 6.0 + 30.0 * h21(vec2(floor(px.y / 40.0), frame));
        float row = floor(px.y / rowH);
        float hit = step(1.0 - g * (0.35 + 0.4 * beat), h21(vec2(row, frame)));
        px.x += hit * (h21(vec2(row, frame + 3.0)) - 0.5) * 300.0 * g;
        // stuck blocks: a block shows a copy of a neighbour block
        vec2 blk = floor(px / 64.0);
        if (h21(blk + frame * 0.71) > 1.0 - 0.3 * g * g)
            px -= vec2(64.0 * floor(1.0 + 3.0 * h21(blk + 7.0)), 0.0);
        // pixel grows
        float ps = max(1.0, floor(1.0 + 10.0 * g * g));
        px = (floor(px / ps) + 0.5) * ps;
    }
    vec2 uv = px / res;
    float split = g * (2.0 + 10.0 * beat) / res.x;
    vec4 s0 = texture(sTD2DInputs[0], uv);
    vec3 c = vec3(texture(sTD2DInputs[0], uv + vec2(split, 0.0)).r, s0.g, texture(sTD2DInputs[0], uv - vec2(split, 0.0)).b);

    if (g > 0.001) {
        // pixel-sort streaks: bright pixels above smear down
        float run = floor(h21(vec2(floor(px.x / 3.0), frame)) * 60.0 * g);
        for (int i = 1; i <= 6; i++) {
            float k = float(i) * run / 6.0;
            vec3 a = texture(sTD2DInputs[0], uv + vec2(0.0, k / res.y)).rgb;
            if (dot(a, vec3(0.33)) > 0.7 && dot(c, vec3(0.33)) < 0.7) c = mix(c, a, 0.8);
        }
        c = mix(c, nearest16(c), smoothstep(0.35, 0.8, g));
    }

    if (uLook.z > 0.0) c = hueShift(c, uLook.z * 6.2832);
    c *= uLook.x;
    c = clamp(c, 0.0, 1.0);
    float a = uLook.y > 0.5 ? uLook.x : max(c.r, max(c.g, c.b));
    fragColor = (vec4(c, a));
}
