pub const STRIDE: usize = 32;
const TRANSPARENT: u32 = 1;
const CUTOUT: u32 = 2;
pub const ADDITIVE: u32 = 8;
const NO_SHADOW: u32 = 16;

/// A screen cut-out writes depth like a solid, even with zero opacity.
pub fn transparent(flags: u32) -> bool {
    flags & CUTOUT == 0 && flags & (TRANSPARENT | ADDITIVE) != 0
}

pub fn casts(record: &[f32; STRIDE]) -> bool {
    record[27] as u32 & (TRANSPARENT | CUTOUT | ADDITIVE | NO_SHADOW) == 0 && record[28] > 0.5
}

/// Keep the light depth pass when the camera moves or the fan blades spin.
/// Replacing geometry invalidates the cache separately, in Renderer::mesh.
pub fn shadow_changed(cache: &mut Vec<f32>, instances: &[f32]) -> bool {
    let mut cursor = 0;
    let mut dirty = cache.is_empty();
    for record in instances
        .as_chunks::<STRIDE>()
        .0
        .iter()
        .filter(|row| casts(row))
    {
        if cache
            .get(cursor..cursor + 17)
            .is_none_or(|old| old[..16] != record[..16] || old[16] != record[25])
        {
            dirty = true;
            cache.truncate(cursor);
            cache.extend_from_slice(&record[..16]);
            cache.push(record[25]);
        }
        cursor += 17;
    }
    if cursor < cache.len() {
        dirty = true;
        cache.truncate(cursor);
    }
    dirty
}

/// Whether the cached shadow was drawn with this mesh. Steam, liquid and
/// labels change shape on most frames without ever casting one.
pub fn shadow_uses(cache: &[f32], mesh: u32) -> bool {
    cache.chunks_exact(17).any(|row| row[16] == mesh as f32)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shadow_pass_tracks_casters_only() {
        let mut cache = vec![];
        let mut rows = [[0.; STRIDE]; 3];
        for (i, row) in rows.iter_mut().enumerate() {
            row[25] = i as f32;
            row[28] = 1.;
        }
        rows[1][27] = NO_SHADOW as f32;
        assert!(shadow_changed(&mut cache, rows.as_flattened()));
        rows[1][1] = 0.4;
        rows[0][16] = 0.9;
        assert!(!shadow_changed(&mut cache, rows.as_flattened()));
        rows[2][13] = 1.;
        assert!(shadow_changed(&mut cache, rows.as_flattened()));
        assert!(shadow_changed(&mut cache, &rows[0]));
        assert!(!shadow_changed(&mut cache, &rows[0]));
        rows[0][28] = 0.15;
        assert!(shadow_changed(&mut cache, &rows[0]));
    }

    #[test]
    fn only_a_casting_mesh_redraws_the_shadow_when_it_deforms() {
        let mut cache = vec![];
        let mut rows = [[0.; STRIDE]; 2];
        for (i, row) in rows.iter_mut().enumerate() {
            row[25] = 7. + i as f32;
            row[28] = 1.;
        }
        rows[1][27] = NO_SHADOW as f32;
        shadow_changed(&mut cache, rows.as_flattened());
        assert!(shadow_uses(&cache, 7));
        assert!(!shadow_uses(&cache, 8));
        assert!(!shadow_uses(&[], 7));
    }

    #[test]
    fn dom_cutout_blends_neither_color_nor_shadow() {
        let mut row = [0.; STRIDE];
        row[28] = 1.;
        row[27] = CUTOUT as f32;
        assert!(!casts(&row));
        assert!(!transparent(CUTOUT | TRANSPARENT));
        assert!(transparent(ADDITIVE));
        assert!(transparent(TRANSPARENT));
        assert!(!transparent(NO_SHADOW));
    }
}
