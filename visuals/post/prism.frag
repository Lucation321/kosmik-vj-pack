// Prism (cn_post): translated from the TouchDesigner rig (cn_post.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Constellation theme post stage: clean at rest, a starry "prism" look with HIGH (Glitch).
// Input 0 = colour content from the cn_* generator (alpha = coverage).
//   uPost = (glitch, time, beat, 0)      uLook = (active, 0, opaque, 0)
// Turning HIGH up: a soft bloom, then four-point star glare on the bright parts (like a star filter on a lens),
// colours split outward from the middle, holographic shimmer lines roll down; near the top rows smear sideways
// on beats and the picture doubles into a mirrored prism.
// Output alpha = max(coverage, brightest channel) so black is transparent in Resolume (1 when opaque).

float h21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

vec4 tex(vec2 uv) { return texture(sTD2DInputs[0], uv); }

void main() {
    vec2 res = uTDOutputInfo.res.zw;
    float g = uPost.x, t = uPost.y, beat = uPost.z;
    vec2 uv = i_uv;
    float frame = floor(t * 20.0);

    // prism doubling at the top of the knob: mirror the outer thirds back over the middle on beats
    float pr = smoothstep(0.8, 1.0, g);
    if (pr > 0.0) {
        float m = abs(uv.x - 0.5);
        uv.x = mix(uv.x, 0.5 + sign(uv.x - 0.5) * abs(m - 0.25 * step(0.5, beat)), pr * step(0.5, beat));
        float row = floor(uv.y * res.y / (4.0 + 20.0 * h21(vec2(frame, 2.0))));
        float smear = step(1.0 - 0.35 * pr * (0.3 + beat), h21(vec2(row, frame)));
        uv.x = mix(uv.x, floor(uv.x * 8.0) / 8.0 + 0.06 * h21(vec2(row, 5.0)), smear * pr);
    }

    // radial colour split
    vec2 d = uv - 0.5;
    float ca = g * g * (0.012 + 0.012 * beat);
    vec4 s = tex(uv);
    vec3 c = vec3(tex(uv + d * ca).r, s.g, tex(uv - d * ca).b);
    float cover = s.a;

    if (g > 0.001) {
        // bloom: 12 taps on a ring
        vec3 bl = vec3(0.0);
        float rad = 0.004 + 0.012 * g;
        for (int k = 0; k < 12; k++) {
            float an = float(k) * 0.5236 + 0.3;
            bl += tex(uv + vec2(cos(an), sin(an)) * rad * vec2(res.y / res.x, 1.0)).rgb;
        }
        bl /= 12.0;
        c += bl * g * 0.8;
        // star-filter glare: streaks on the bright parts, horizontal + vertical
        vec3 gl = vec3(0.0);
        float stp = (0.004 + 0.01 * g);
        for (int k = 1; k <= 6; k++) {
            float w = 1.0 - float(k) / 7.0;
            vec2 o = vec2(float(k) * stp * res.y / res.x, 0.0);
            vec2 o2 = vec2(0.0, float(k) * stp);
            vec3 sm = tex(uv + o).rgb + tex(uv - o).rgb + tex(uv + o2).rgb + tex(uv - o2).rgb;
            gl += max(sm - 2.4, 0.0) * w;
        }
        c += gl * smoothstep(0.25, 0.7, g) * 0.35;
        // holographic shimmer lines
        float sh = sin(uv.y * 260.0 + t * 6.0) * 0.5 + 0.5;
        float band = smoothstep(0.3, 0.0, abs(fract(uv.y * 0.7 - t * 0.15) - 0.5));
        c *= 1.0 + smoothstep(0.4, 0.9, g) * (0.12 * sh + 0.25 * band);
        cover = max(cover, max(bl.r, max(bl.g, bl.b)) * g);
    }

    float act = uLook.x;
    c = clamp(c * act, 0.0, 1.0);
    float a = uLook.z > 0.5 ? act : clamp(max(cover * act, max(c.r, max(c.g, c.b))), 0.0, 1.0);
    fragColor = (vec4(c, a));
}
