//! Jester Dyne cabinet captures. Sources and conversion steps are in ir/README.md.
const TAPS: usize = 2048;
pub const RATE: f32 = 48000.0;

// Decode signed 24-bit little-endian samples at compile time.
const fn decode(bytes: &[u8; TAPS * 3]) -> [f32; TAPS] {
    let mut samples = [0.0; TAPS];
    let mut i = 0;
    while i < TAPS {
        let offset = i * 3;
        let sample = i32::from_le_bytes([0, bytes[offset], bytes[offset + 1], bytes[offset + 2]]);
        samples[i] = sample as f32 / 2147483648.0;
        i += 1;
    }
    samples
}

pub static VINTAGE_30: [f32; TAPS] = decode(include_bytes!("../ir/vintage30.pcm"));
pub static GREENBACK: [f32; TAPS] = decode(include_bytes!("../ir/greenback.pcm"));
