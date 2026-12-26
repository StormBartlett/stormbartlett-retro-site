// Halves a colour map: each texel is the average of the four above it.
@group(0) @binding(0) var map: texture_2d<f32>;
@group(0) @binding(1) var linear_sampler: sampler;

struct Corner {
    @builtin(position) at: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn vertex(@builtin(vertex_index) i: u32) -> Corner {
    let uv = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
    return Corner(vec4f(uv * vec2f(2., -2.) + vec2f(-1., 1.), 0., 1.), uv);
}

@fragment fn fragment(corner: Corner) -> @location(0) vec4f {
    return textureSampleLevel(map, linear_sampler, corner.uv, 0.);
}
