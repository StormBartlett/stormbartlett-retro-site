struct Scene {
    view_proj: mat4x4f,
    eye_time: vec4f,
    light: mat4x4f,
}
@group(0) @binding(0) var<uniform> scene: Scene;
@group(1) @binding(0) var sun: texture_depth_2d;
@group(1) @binding(1) var compare: sampler_comparison;
@group(2) @binding(0) var albedo: texture_2d<f32>;
@group(2) @binding(1) var linear_sampler: sampler;

struct Mesh {
    @location(0) p: vec3f,
    @location(1) n: vec3f,
    @location(2) uv: vec2f,
    @location(3) color: vec3f,
    @location(4) x: vec4f,
    @location(5) y: vec4f,
    @location(6) z: vec4f,
    @location(7) translation: vec4f,
    @location(8) tint: vec4f,
    @location(9) glow: vec4f,
    @location(10) info: vec4f,
    @location(11) fx: vec4f,
}

struct Pixel {
    @builtin(position) screen: vec4f,
    @location(0) world: vec3f,
    @location(1) normal: vec3f,
    @location(2) uv: vec2f,
    @location(3) color: vec4f,
    @location(4) glow: vec4f,
    @location(5) material: vec3f,
    @location(6) @interpolate(flat) flags: u32,
}

fn world(m: Mesh) -> vec4f {
    return mat4x4f(m.x, m.y, m.z, m.translation) * vec4f(m.p, 1.);
}

@vertex fn shadow_vertex(m: Mesh) -> @builtin(position) vec4f {
    return scene.light * world(m);
}

@vertex fn vertex(m: Mesh) -> Pixel {
    var result: Pixel;
    let p = world(m);
    result.world = p.xyz;
    var clip = scene.view_proj * p;
    // The shared CPU camera projects to [-w, w]. WebGPU clips depth to [0, w].
    clip.z = (clip.z + clip.w) * 0.5;
    result.screen = clip;
    let adjugate = mat3x3f(cross(m.y.xyz, m.z.xyz), cross(m.z.xyz, m.x.xyz), cross(m.x.xyz, m.y.xyz));
    let n = adjugate * m.n;
    result.normal = n * inverseSqrt(max(1e-20, dot(n, n)));
    result.uv = m.uv;
    result.color = m.tint * vec4f(m.color, 1.);
    result.glow = m.glow;
    result.material = vec3f(m.info.x, m.fx.x, m.fx.y);
    result.flags = u32(m.info.w);
    return result;
}

fn visibility(p: vec3f, n: vec3f) -> f32 {
    let light = scene.light * vec4f(p + n * .003, 1.);
    let uv = light.xy * vec2f(.5, -.5) + .5;
    if any(abs(light.xy) > vec2f(.998)) { return 1.; }
    let z = light.z - .00018;
    let r = .72 / 2048.;
    return .25 * (
        textureSampleCompareLevel(sun, compare, uv + vec2f(-r, -r), z) +
        textureSampleCompareLevel(sun, compare, uv + vec2f( r, -r), z) +
        textureSampleCompareLevel(sun, compare, uv + vec2f( r,  r), z) +
        textureSampleCompareLevel(sun, compare, uv + vec2f(-r,  r), z));
}

fn studio(base:vec3f, n:vec3f, p:vec3f, metal:f32, rough:f32) -> vec3f {
    let l = normalize(vec3f(-3., 6., 4.));
    let rim = normalize(vec3f(4., 2., -4.));
    let v = normalize(scene.eye_time.xyz - p);
    let fresnel = pow(1. - clamp(dot(n,v), 0., 1.), 5.);
    let f0 = mix(vec3f(.04), base, metal);
    let vis = mix(.23, 1., visibility(p, n));
    let hemi = mix(vec3f(.16, .126, .095), vec3f(.42, .48, .56), .5 + .5*n.y);
    let direct = max(0.,dot(n,l)) * vis * vec3f(1.02, .90, .74);
    let edge = max(0.,dot(n,rim)) * vec3f(.29, .47, .65);
    let diffuse = (hemi + direct + edge) * base * (1. - metal);
    let reflection = reflect(-v, n);
    // An analytic ceiling softbox and a narrow, cooler strip on the right.
    // Keep the space between light cards dark, particularly in glass
    // and near grazing angles on the textured work surface.
    let sky = smoothstep(-.35, .82, reflection.y);
    let strip = 1. - smoothstep(.025, .052 + rough * .23, abs(reflection.x - .72));
    let card = 1. - smoothstep(.02, .09 + rough * .26, abs(reflection.z + .52));
    let studio_env = mix(vec3f(.035,.029,.022), vec3f(.095,.13,.17), sky)
        + strip * vec3f(.56, .82, 1.) * (1.-rough)
        + card * vec3f(.89,.82,.73) * (1.-rough) * sky
        + smoothstep(.93 - .24*rough, .97, reflection.y) * vec3f(1.26,1.13,.96);
    let exponent = max(3., 2./max(.003, rough*rough*rough*rough) - 2.);
    let spec = pow(max(0.,dot(n,normalize(v+l))), exponent) * (.25 + exponent * .033) * vis;
    let reflected = mix(f0, vec3f(1. - rough*.82), fresnel) * (studio_env + spec);
    return diffuse + reflected;
}

fn srgb(v: vec3f) -> vec3f {
    return select(1.055 * pow(max(v,vec3f(0.)),vec3f(1./2.4)) - .055, 12.92 * v, v <= vec3f(.0031308));
}

@fragment fn shade(i: Pixel, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let texel = textureSample(albedo, linear_sampler, i.uv);
    if (i.flags & 2u) != 0u {
        // Write depth for the DOM display, even when its WebGPU alpha is zero.
        return vec4f(0., 0., 0., i.color.a);
    }
    let bayer = array<f32,16>(0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
    let cell = (vec2u(i.screen.xy) / 2u) % vec2u(4);
    let threshold = (bayer[cell.x + cell.y * 4u] + .5) / 16.;
    if i.material.y < threshold { discard; }
    let base = i.color.rgb * texel.rgb;
    var alpha = i.color.a * texel.a;
    var rgb = base;
    if (i.flags & 4u) == 0u {
        let n = normalize(select(-i.normal, i.normal, front));
        rgb = studio(base, n, i.world, i.material.x, max(.03, i.glow.a));
        // A filmic toe keeps dark graphite distinct from silver. Shape
        // the LED highlights separately so saturated green survives.
        let exposure = max(vec3f(0.), rgb * vec3f(.83,.81,.78));
        rgb = (exposure*(2.51*exposure+.03))/(exposure*(2.43*exposure+.59)+.14);
        rgb += (i.glow.rgb * 1.25) / (1. + i.glow.rgb * .72);
        // The case window is a thin closed solid. Both faces contribute
        // to opacity, so attenuate each one and retain glancing reflections.
        if (i.flags & 1u) != 0u && i.glow.a < .22 {
            let facing = abs(dot(n, normalize(scene.eye_time.xyz - i.world)));
            alpha *= .31 + .65 * pow(1. - min(1.,facing), 3.);
        }
    }
    if (i.flags & 32u) != 0u { alpha *= 1. - smoothstep(.05, 1., i.uv.y); }
    if (i.flags & 64u) != 0u {
        let r = length(i.uv-.5)*2.;
        let t = i.material.z;
        alpha *= 1.-smoothstep(0.,.12,abs(r-t))+.35*(1.-smoothstep(0.,.08,abs(r-t*.62)));
    }
    alpha = clamp(alpha,0.,1.);
    return vec4f(srgb(rgb) * alpha, alpha);
}
