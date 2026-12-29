//! Narrow ABI for deterministic, coarse public coverage cells.
use burin_core::{Profile, zone::cell_from_point};

#[unsafe(no_mangle)]
pub extern "C" fn atlas_cell(longitude: f64, latitude: f64) -> u32 {
    cell_from_point(&Profile::ogc(), longitude, latitude, 3)
        .ok()
        .and_then(|cid| u32::try_from(cid).ok())
        .unwrap_or(0)
}
