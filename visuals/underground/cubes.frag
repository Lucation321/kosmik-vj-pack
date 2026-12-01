// Cubes: translated from the TouchDesigner rig (ug_cubes.frag) by tools/td2ffgl.py.
// Edit this file from now on; see plugin/glsl/kz_header.glsl for the uniforms and inputs.
// Underground / Cubes: isometric cube field (after the "isometric cubes" pattern). Static at rest.
//   uAudio = (low, mid, high, beat)   uCtl = (intensity, speed, organic, hue)
//   uTime  = (phase, aspect, glitch, beatcount)   uExtra = (scene, 0, 0, 0)
// LOW (speed) rolls a wave of turning faces across the field, MID (organic) scatters it,
// bass lights the filled faces, beats flash single cubes. Scenes: 0 field, 1 big cubes, 2 outlines only.

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

const vec2 S = vec2(1.0, 1.7320508);

// pointy-top hexagon cell: xy = position inside the cell, zw = cell id
vec4 hexCell(vec2 p) {
    vec4 hc = floor(vec4(p, p - vec2(0.5, 1.0)) / S.xyxy) + 0.5;
    vec4 h = vec4(p - hc.xy * S, p - (hc.zw + 0.5) * S);
    return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hc.xy) : vec4(h.zw, hc.zw + 0.5);
}

float seg(vec2 p, vec2 d, float len) { return length(p - d * clamp(dot(p, d), 0.0, len)); }

void main() {
    float scene = mod(uExtra.x, 3.0);
    vec2 uv = (i_uv - 0.5) * vec2(uTime.y, 1.0);
    float rows = scene < 0.5 ? 9.0 : (scene < 1.5 ? 4.0 : 16.0);
    vec2 p = uv * rows;
    float lw = rows / 720.0 * 1.3;                      // ~1.3 px lines

    vec4 hcell = hexCell(p);
    vec2 q = hcell.xy, id = hcell.zw;
    float t = uTime.x, organic = uCtl.z;
    float low = uAudio.x, high = uAudio.z, beat = uAudio.w;

    // which of the three faces is filled: 0 top, 1 left, 2 right. Classic pattern = left.
    float wave = floor(t * 0.6 - length(id) * 0.12 + step(hash(id + 3.3), organic * organic) * hash(id) * 3.0);
    float filled = mod(1.0 + wave, 3.0);

    float a = degrees(atan(q.y, q.x));
    float face = (a > 30.0 && a <= 150.0) ? 0.0 : ((a > 150.0 || a <= -90.0) ? 1.0 : 2.0);

    const float R = 0.57735;
    float edge = 0.5 - max(dot(abs(q), S * 0.5), abs(q.x));               // distance to the hexagon border
    float spokes = min(seg(q, vec2(0.8660254, 0.5), R), min(seg(q, vec2(-0.8660254, 0.5), R), seg(q, vec2(0.0, -1.0), R)));
    float line = 1.0 - smoothstep(lw * 0.5, lw * 1.5, min(edge, spokes));

    float fill = (scene < 1.5 && face == filled) ? 0.3 + 0.35 * low * (0.6 + 0.4 * sin(length(id) * 0.7 - uTime.w * 1.57)) : 0.0;
    // organic also knocks out a few cubes completely
    float hole = step(hash(id + 7.0), organic * 0.35);
    float flash = step(hash(id + mod(floor(uTime.w), 61.0)), beat * 0.04);
    float v = max(line * (0.75 + 0.25 * high), fill) * (1.0 - hole) + flash * 0.9;
    v *= 0.35 + 0.65 * uCtl.x;
    fragColor = (vec4(vec3(clamp(v, 0.0, 1.0)), 1.0));
}
