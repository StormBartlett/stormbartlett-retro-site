#[cfg(any(test, target_arch = "wasm32"))]
mod batches;
#[cfg(target_arch = "wasm32")]
mod renderer;

#[cfg(test)]
mod tests {
    #[test]
    fn shaders_validate() {
        for source in [include_str!("studio.wgsl"), include_str!("shrink.wgsl")] {
            let shader = naga::front::wgsl::parse_str(source)
                .unwrap_or_else(|err| panic!("{}", err.emit_to_string(source)));
            naga::valid::Validator::new(
                naga::valid::ValidationFlags::all(),
                naga::valid::Capabilities::empty(),
            )
            .validate(&shader)
            .unwrap_or_else(|err| panic!("{}", err.emit_to_string(source)));
        }
    }
}
