// Crt (sv_post): translated from the TouchDesigner rig (sv_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Saver theme post stage: a clean picture at rest, an old CRT monitor with HIGH (Glitch).
// Input 0 = colour content from the sv_* generator (alpha = coverage of solid things, 0 for pure light).
//   uPost = (glitch, time, beat, 0)      uLook = (active, 0, opaque, 0)
// Turning HIGH up: the screen bulges into a curved tube with dark corners, scanlines and an RGB phosphor mask
// appear, colours fringe, a bright roll bar drifts up, rows tear on beats and at the top end pixels grow into blocks.
// Output alpha = max(coverage, brightest channel) so black is transparent in Resolume (1 when opaque).

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 res = uTD2DInfos[0].res.zw;
    float g = uPost.x, t = uPost.y, beat = uPost.z;

    // curved tube
    vec2 cc = i_uv - 0.5;
    float k = 0.28 * smoothstep(0.05, 0.7, g);
    cc *= 1.0 + k * dot(cc, cc) * vec2(0.9, 1.3);
    vec2 edge = smoothstep(vec2(0.5), vec2(0.5 - 0.004 - 0.02 * k), abs(cc));
    float inside = edge.x * edge.y;
    vec2 px = (cc + 0.5) * res;

    // torn rows (beats tear more)
    float frame = floor(t * 12.0);
    float rowH = 4.0 + floor(18.0 * h21(vec2(frame, 3.1)));
    float row = floor(px.y / rowH);
    float hit = step(1.0 - g * g * (0.2 + 0.6 * beat), h21(vec2(row, frame)));
    px.x += hit * (h21(vec2(row, frame + 1.0)) - 0.5) * 180.0 * g;

    // blocks only near the top of the knob
    float ps = max(1.0, floor(1.0 + 14.0 * pow(g, 3.0)));
    vec2 uv = (floor(px / ps) + 0.5) * ps / res;

    float ca = g * (1.5 + 3.0 * beat + 4.0 * hit) / res.x;
    vec4 s = texture(sTD2DInputs[0], uv);
    vec3 c = vec3(texture(sTD2DInputs[0], uv + vec2(ca, 0.0)).r, s.g, texture(sTD2DInputs[0], uv - vec2(ca, 0.0)).b);
    float a = max(s.a, max(c.r, max(c.g, c.b)));

    // scanlines + phosphor triads + roll bar
    float sl = 0.5 + 0.5 * cos(px.y * 6.28318 / 3.0);
    float sc = mix(1.0, 0.45 + 0.55 * sl, smoothstep(0.0, 0.5, g));
    int col3 = int(mod(floor(px.x), 3.0));
    vec3 mask = col3 == 0 ? vec3(1.0, 0.55, 0.55) : (col3 == 1 ? vec3(0.55, 1.0, 0.55) : vec3(0.55, 0.55, 1.0));
    c *= sc * mix(vec3(1.0), mask * 1.25, 0.6 * smoothstep(0.2, 0.8, g));
    float bar = fract(-t * 0.08);
    c += vec3(0.06) * smoothstep(0.08, 0.0, abs(vUV.y - bar)) * smoothstep(0.3, 0.7, g) * (0.3 + a);
    float vig = 1.0 - k * 2.2 * dot(cc, cc);
    c *= vig;

    float act = uLook.x * inside;
    c = clamp(c * act, 0.0, 1.0);
    a = uLook.z > 0.5 ? act : clamp(max(a * act, max(c.r, max(c.g, c.b))), 0.0, 1.0);
    fragColor = (vec4(c, a));
}
