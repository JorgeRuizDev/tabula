use super::{Guitar, Pick, Touch};
use std::cell::RefCell;

use super::rack::Rack;
use super::resonance::Coupling;
const BLOCK: usize = 128;
const MAX_IR: usize = 8192;
thread_local! {
    static RACKS: RefCell<Vec<Rack>> = const { RefCell::new(Vec::new()) };
    static COUPLING: RefCell<Option<Coupling>> = const { RefCell::new(None) };
    static IR: RefCell<[f32; MAX_IR]> = const { RefCell::new([0.0; MAX_IR]) };
}
thread_local! {
    static STATE: RefCell<(Guitar,[f32;BLOCK])> = RefCell::new((Guitar::new(48000.0,&[]),[0.0;BLOCK]));
}

#[no_mangle]
pub extern "C" fn init(rate: f32, count: usize) -> *const f32 {
    if count == 0 || count > 8192 || !(8000.0..=192000.0).contains(&rate) {
        return std::ptr::null();
    }
    COUPLING.with_borrow_mut(|c| *c = None);
    RACKS.with_borrow_mut(Vec::clear);
    STATE.with_borrow_mut(|(guitar, out)| {
        *guitar = Guitar::new(rate, &vec![110.0; count]);
        out.as_ptr()
    })
}

#[no_mangle]
pub extern "C" fn pluck(
    index: usize,
    fret: f32,
    position: f32,
    pickup: f32,
    strength: f32,
    palm: f32,
    seed: u32,
) {
    STATE.with_borrow_mut(|(g, _)| {
        instrument(g, index, 27);
        g.pluck(
            index,
            fret,
            Pick {
                position,
                pickup,
                strength,
                palm,
            },
            seed,
        )
    });
}

#[no_mangle]
pub extern "C" fn slide(index: usize, fret: f32, frames: usize) {
    STATE.with_borrow_mut(|(g, _)| g.slide(index, fret, frames));
}

#[no_mangle]
pub extern "C" fn damp(index: usize, touch: u32) {
    // Older callers give just the string: the hand stops it.
    let touch = match touch {
        1 => Touch::Lift,
        2 => Touch::Ring,
        _ => Touch::Hand,
    };
    STATE.with_borrow_mut(|(g, _)| g.damp(index, touch));
}

#[no_mangle]
pub extern "C" fn set_feedback(index: usize, amount: f32) {
    STATE.with_borrow_mut(|(g, _)| g.set_feedback(index, amount));
}

#[no_mangle]
pub extern "C" fn cross_fret(index: usize, hz: f32, force: f32) {
    STATE.with_borrow_mut(|(g, _)| g.cross_fret(index, hz, force));
}

#[no_mangle]
pub extern "C" fn scrape(index: usize, speed: f32, seconds: f32, level: f32) {
    STATE.with_borrow_mut(|(g, _)| g.scrape(index, speed, seconds, level));
}

#[no_mangle]
pub extern "C" fn set_wait(index: usize, frames: usize, rest: usize) {
    STATE.with_borrow_mut(|(g, _)| g.set_wait(index, frames, rest));
}

#[no_mangle]
pub extern "C" fn render(frames: usize) {
    STATE.with_borrow_mut(|(g, out)| {
        let out = &mut out[..frames.min(BLOCK)];
        COUPLING.with_borrow_mut(|coupling| {
            let Some(c) = coupling else {
                return g.render(out);
            };
            out.fill(0.0);
            let mut temp = [0.0; BLOCK];
            for index in 0..g.strings.len() {
                if !g.is_alive(index) {
                    continue;
                }
                let samples = &mut temp[..out.len()];
                g.render_one(index, samples);
                c.excite(index, samples, 1.0, g.strings[index].muted);
                for (dst, sample) in out.iter_mut().zip(samples) {
                    *dst += *sample;
                }
            }
        });
    });
}

#[no_mangle]
pub extern "C" fn set_open(index: usize, hz: f32) {
    STATE.with_borrow_mut(|(g, _)| {
        if let Some(open) = g.open.get_mut(index) {
            if (8.0..=12000.0).contains(&hz) {
                *open = hz;
                COUPLING.with_borrow_mut(|coupling| {
                    if let Some(c) = coupling {
                        c.set_open(index, g.rate, hz);
                    }
                });
            }
        }
    })
}

#[no_mangle]
pub extern "C" fn attack(
    index: usize,
    hz: f32,
    fret: f32,
    position: f32,
    pickup: f32,
    strength: f32,
    palm: f32,
    seed: u32,
    program: u8,
) {
    STATE.with_borrow_mut(|(g, _)| {
        instrument(g, index, program);
        g.attack(
            index,
            hz,
            fret,
            Pick {
                position,
                pickup,
                strength,
                palm,
            },
            seed,
            program,
        )
    });
}

fn instrument(g: &Guitar, slot: usize, program: u8) {
    if let Some(string) = g.strings.get(slot) {
        RACKS.with_borrow_mut(|racks| {
            if let Some(r) = racks.get_mut(string.rack) {
                r.set_instrument(program);
            }
        });
    }
}

#[no_mangle]
pub extern "C" fn set_technique(slot: usize, flags: u32) {
    STATE.with_borrow_mut(|(g, _)| g.set_technique(slot, flags));
}

#[no_mangle]
pub extern "C" fn connect(index: usize, hz: f32) -> bool {
    STATE.with_borrow_mut(|(g, _)| g.connect(index, hz))
}

#[no_mangle]
pub extern "C" fn retune(index: usize, hz: f32, frames: usize) {
    STATE.with_borrow_mut(|(g, _)| g.retune(index, hz, frames));
}

#[no_mangle]
pub extern "C" fn render_one(index: usize, frames: usize, gain: f32) -> bool {
    STATE.with_borrow_mut(|(g, out)| {
        let samples = &mut out[..frames.min(BLOCK)];
        let active = g.is_alive(index);
        let alive = g.render_one(index, samples);
        if active {
            // Older callers supply just index and frames. JS converts the
            // missing float argument to NaN.
            let gain = if gain.is_finite() { gain } else { 1.0 };
            COUPLING.with_borrow_mut(|coupling| {
                if let Some(c) = coupling {
                    c.excite(index, samples, gain, g.strings[index].muted);
                }
            });
        }
        alive
    })
}

#[no_mangle]
pub extern "C" fn reset() {
    super::ensemble::reset();
    STATE.with_borrow_mut(|(g, _)| {
        for v in &mut g.strings {
            *v = super::StringVoice {
                rack: v.rack,
                pickup: v.pickup,
                ..Default::default()
            };
        }
    });
    COUPLING.with_borrow_mut(|c| {
        if let Some(c) = c {
            c.clear();
        }
    });
    RACKS.with_borrow_mut(|racks| racks.iter_mut().for_each(Rack::clear));
}

#[no_mangle]
pub extern "C" fn prepare_racks(count: usize) -> bool {
    if count > 64 {
        return false;
    }
    let rate = STATE.with_borrow(|(g, _)| {
        COUPLING.with_borrow_mut(|c| *c = Some(Coupling::new(g)));
        g.rate
    });
    RACKS.with_borrow_mut(|racks| *racks = (0..count).map(|_| Rack::new(rate)).collect());
    true
}

#[no_mangle]
pub extern "C" fn set_string_rack(slot: usize, rack: usize, staff: usize) {
    if RACKS.with_borrow(|racks| rack < racks.len()) {
        STATE.with_borrow_mut(|(g, _)| {
            if let Some(v) = g.strings.get_mut(slot) {
                v.rack = rack;
            }
        });
        COUPLING.with_borrow_mut(|c| {
            if let Some(c) = c {
                c.assign(slot, rack, staff);
            }
        });
    }
}

#[no_mangle]
pub extern "C" fn set_fx(
    id: usize,
    gate: f32,
    pedal: f32,
    bass: f32,
    mid: f32,
    treble: f32,
    flanger: f32,
    reverb: f32,
    pickup: u32,
    blend: f32,
) {
    RACKS.with_borrow_mut(|racks| {
        if let Some(rack) = racks.get_mut(id) {
            rack.set_fx([gate, pedal, bass, mid, treble, flanger, reverb]);
            STATE.with_borrow_mut(|(g, _)| {
                for index in 0..g.strings.len() {
                    if g.strings[index].rack == id {
                        g.set_pickup(index, pickup, blend);
                    }
                }
            });
        }
    });
}

#[no_mangle]
pub extern "C" fn set_board(id: usize, order: u32, bypass: u32, cabinet: u32, resonance: f32) {
    RACKS.with_borrow_mut(|racks| {
        if let Some(r) = racks.get_mut(id) {
            r.set_board(order, bypass, cabinet, resonance);
        }
    });
}

#[no_mangle]
pub extern "C" fn set_order(id: usize, lo: u32, hi: u32) {
    RACKS.with_borrow_mut(|racks| {
        if let Some(r) = racks.get_mut(id) {
            r.set_order(lo, hi);
        }
    });
}

#[no_mangle]
pub extern "C" fn ir_buffer() -> *mut f32 {
    IR.with_borrow_mut(|ir| ir.as_mut_ptr())
}

#[no_mangle]
pub extern "C" fn load_ir(id: usize, len: usize, rate: f32) -> bool {
    if !(1..=MAX_IR).contains(&len) || !(8000.0..=192000.0).contains(&rate) {
        return false;
    }
    RACKS.with_borrow_mut(|racks| {
        let Some(r) = racks.get_mut(id) else {
            return false;
        };
        IR.with_borrow(|ir| r.load_ir(&ir[..len], rate))
    })
}

#[no_mangle]
pub extern "C" fn set_rack(id: usize, amp: u32, drive: f32, tone: f32, chorus: f32, delay: f32) {
    RACKS.with_borrow_mut(|racks| {
        if let Some(r) = racks.get_mut(id) {
            r.set(amp, drive, tone, chorus, delay)
        }
    });
}

#[no_mangle]
pub extern "C" fn process_rack(id: usize, frames: usize) {
    RACKS.with_borrow_mut(|racks| {
        if let Some(r) = racks.get_mut(id) {
            STATE.with_borrow_mut(|(_, out)| {
                let samples = &mut out[..frames.min(BLOCK)];
                COUPLING.with_borrow_mut(|coupling| {
                    if let Some(c) = coupling {
                        let mut levels = [0.0; BLOCK];
                        r.resonance(&mut levels[..samples.len()]);
                        c.process(id, samples, &levels);
                    }
                });
                r.process(samples);
            });
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    fn play(slot_rack: usize, staff: usize, palm: f32, one_at_a_time: bool) -> Vec<f32> {
        init(48000.0, 2);
        prepare_racks(2);
        // The frontend supplies tuning after prepare, the lab before it.
        set_open(0, 220.0);
        set_open(1, 220.0);
        set_string_rack(1, slot_rack, staff);
        set_rack(0, 1, 0.5, 0.5, 0.0, 0.0);
        pluck(0, 0.0, 0.145, 0.19, 0.75, palm, 53);
        let mut tail = Vec::new();
        for i in 0..300 {
            if i == 180 {
                damp(0, 0);
            }
            if one_at_a_time {
                render_one(0, 128, 1.0);
            } else {
                render(128);
            }
            process_rack(0, 128);
            if i >= 220 {
                STATE.with_borrow(|(_, out)| tail.extend_from_slice(out));
            }
        }
        reset();
        render(128);
        process_rack(0, 128);
        STATE.with_borrow(|(_, out)| assert_eq!(*out, [0.0; 128]));
        tail
    }

    #[test]
    fn sympathetic_tail_only_on_other_open_strings_of_the_same_staff() {
        let tail = play(0, 0, 0.0, false);
        assert_eq!(tail, play(0, 0, 0.0, true));
        assert!(tail.iter().any(|x| x.abs() > 0.001));
        for silent in [
            play(1, 0, 0.0, false),
            play(0, 1, 0.0, true),
            play(0, 0, 0.79, false),
        ] {
            assert!(silent.iter().all(|&x| x == 0.0));
        }
    }
}
