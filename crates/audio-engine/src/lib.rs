//! The guitar and bass of Tabula, as physical models of their strings, with the amp, the effects
//! and the cabinet they play through. A dynamically sized bank: each slot is one physical string.
use std::f32::consts::TAU;

pub mod convolver;
mod fx;
mod guitar;
mod ir;
mod parts;
pub mod rack;
mod voice;

pub use guitar::Guitar;
pub use parts::Touch;
pub use voice::Pick;
// What the modules of the crate share
use parts::*;
use voice::*;

#[cfg(any(test, target_arch = "wasm32"))]
mod ensemble;
#[cfg(any(test, target_arch = "wasm32"))]
mod resonance;
#[cfg(any(test, target_arch = "wasm32"))]
mod wasm;

#[cfg(test)]
mod tests;
