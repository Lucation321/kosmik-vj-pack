// Pixel (ug_post): translated from the TouchDesigner rig (ug_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Underground theme post stage: pixel grid + ordered dither + mono / accent colour + digital tears.
// Input 0 = grey content from the ug_* generator.
//   uPost  = (glitch, time, beat, hue)      uLook = (intensity, pixel base, dither levels, 0)
// Glitch 0 = clean small pixels; turning HIGH up grows the pixels, tears rows and splits RGB.
// Hue 0 = cold white; FILTER up = one accent colour, only in the highlights.

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

float bayer4(vec2 p) {
    ivec2 i = ivec2(mod(p, 4.0));
    int k = i.x + i.y * 4;
    float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
    return (m[k] + 0.5) / 16.0;
}

vec3 accent(float h) {
    return 0.55 + 0.45 * cos(6.28318 * (vec3(0.0, 0.33, 0.67) + h));
}

float lum(vec2 uv) {
    return dot(texture(sTD2DInputs[0], uv).rgb, vec3(0.299, 0.587, 0.114));
}

void main() {
    vec2 res = uTD2DInfos[0].res.zw;
    vec2 px = i_uv * res;
    float g = uPost.x, t = uPost.y, beat = uPost.z, hue = uPost.w;

    // pixel size: a fixed fine grid at rest, big blocks with glitch
    float ps = floor(uLook.y + 26.0 * g * g);

    // digital tears: whole rows slide sideways, re-rolled ~10 times a second
    float frame = floor(t * 10.0);
    float rowH = max(ps * 3.0, 8.0);
    float row = floor(px.y / rowH);
    float hit = step(1.0 - g * (0.45 + 0.4 * beat), h21(vec2(row, frame)));
    px.x += hit * (h21(vec2(row, frame + 1.0)) - 0.5) * 220.0 * g;

    vec2 cell = (floor(px / ps) + 0.5) * ps;
    vec2 uv = cell / res;
    float split = (1.0 + 10.0 * hit) * g * ps / res.x;
    vec3 c = vec3(lum(uv + vec2(split, 0.0)), lum(uv), lum(uv - vec2(split, 0.0)));

    // ordered dither to a few grey levels: the crunchy 1-bit-ish look
    float levels = uLook.z;
    float d = bayer4(floor(px / ps)) - 0.5;
    vec3 q = clamp(floor(c * (levels - 1.0) + 0.5 + d) / (levels - 1.0), 0.0, 1.0);

    // cold white at rest, an accent colour creeps into the highlights as the FILTER knob turns
    float l = q.g;
    vec3 col = mix(q * vec3(0.86, 0.88, 0.9), q * accent(hue) * 1.25, smoothstep(0.0, 0.06, hue) * smoothstep(0.2, 0.9, l));
    col *= uLook.x;
    col = clamp(col, 0.0, 1.0);
    fragColor = (vec4(col, max(col.r, max(col.g, col.b))));
}
