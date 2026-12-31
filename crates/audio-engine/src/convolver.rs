//! Zero-latency mono FIR. The first block is evaluated sample by sample.
//! Overlap-save computes the later taps one block ahead, regardless of render size.
use crate::ir;
use std::cell::RefCell;
use std::f32::consts::{PI, TAU};
use std::rc::Rc;

const BLOCK: usize = 128;
const FFT: usize = 2 * BLOCK;
const BINS: usize = BLOCK + 1;
const TAPS: usize = 4096;
const PARTITIONS: usize = TAPS / BLOCK - 1;
const MAX_INPUT: usize = 8192;

#[derive(Clone, Copy, Default)]
struct Complex {
    re: f32,
    im: f32,
}

impl Complex {
    fn mul(self, other: Self) -> Self {
        Self {
            re: self.re * other.re - self.im * other.im,
            im: self.re * other.im + self.im * other.re,
        }
    }
}

type Spectrum = [Complex; BINS];

struct Fourier {
    roots: Vec<Complex>,
    scratch: Vec<Complex>,
}

impl Fourier {
    fn new() -> Self {
        let roots = (0..TAPS / 2)
            .map(|k| {
                let (im, re) = (-TAU * k as f32 / TAPS as f32).sin_cos();
                Complex { re, im }
            })
            .collect();
        Self {
            roots,
            scratch: vec![Complex::default(); TAPS],
        }
    }

    // The short audio transforms and the full response measurement share a table.
    fn transform(&mut self, n: usize, inverse: bool) {
        let data = &mut self.scratch[..n];
        for i in 1..n {
            let j = i.reverse_bits() >> (usize::BITS - n.trailing_zeros());
            if i < j {
                data.swap(i, j);
            }
        }
        let mut size = 2;
        while size <= n {
            for group in data.chunks_exact_mut(size) {
                let (left, right) = group.split_at_mut(size / 2);
                for (i, (a, b)) in left.iter_mut().zip(right).enumerate() {
                    let mut w = self.roots[i * (TAPS / size)];
                    if inverse {
                        w.im = -w.im;
                    }
                    let t = b.mul(w);
                    *b = Complex {
                        re: a.re - t.re,
                        im: a.im - t.im,
                    };
                    a.re += t.re;
                    a.im += t.im;
                }
            }
            size *= 2;
        }
    }

    fn forward(&mut self, input: &[f32], output: &mut Spectrum) {
        self.scratch[..FFT].fill(Complex::default());
        for (c, &x) in self.scratch.iter_mut().zip(input) {
            c.re = x;
        }
        self.transform(FFT, false);
        output.copy_from_slice(&self.scratch[..BINS]);
    }

    fn inverse_tail(&mut self, output: &mut [f32; BLOCK]) {
        for k in 1..BLOCK {
            let c = self.scratch[k];
            self.scratch[FFT - k] = Complex {
                re: c.re,
                im: -c.im,
            };
        }
        self.transform(FFT, true);
        for (x, c) in output.iter_mut().zip(&self.scratch[BLOCK..FFT]) {
            *x = c.re / FFT as f32;
        }
    }
}

fn sinc(x: f32) -> f32 {
    if x.abs() < 1e-6 {
        return 1.0;
    }
    let angle = PI * x;
    angle.sin() / angle
}

fn resample(input: &[f32], ratio: f32, output: &mut [f32]) {
    if ratio == 1.0 {
        output.copy_from_slice(&input[..output.len()]);
        return;
    }
    // A Lanczos window limits ringing. Reduce the cutoff before downsampling.
    let cutoff = ratio.min(1.0);
    let radius = 12.0 / cutoff;
    for (i, y) in output.iter_mut().enumerate() {
        let center = i as f32 / ratio;
        let lo = (center - radius).ceil() as usize;
        let hi = ((center + radius).floor() as usize + 1).min(input.len());
        *y = input[lo..hi]
            .iter()
            .enumerate()
            .map(|(j, &x)| {
                let offset = (center - (j + lo) as f32) * cutoff;
                x * sinc(offset) * sinc(offset / 12.0)
            })
            .sum();
    }
}

struct Response {
    taps: Vec<f32>,
    len: usize,
}

impl Response {
    fn new() -> Self {
        Self {
            taps: vec![0.0; TAPS],
            len: 0,
        }
    }

    fn prepare(&mut self, input: &[f32], source_rate: f32, rate: f32, fft: &mut Fourier) -> bool {
        if input.is_empty()
            || input.len() > MAX_INPUT
            || !(8000.0..=192000.0).contains(&source_rate)
            || input.iter().any(|x| !x.is_finite() || x.abs() > 16.0)
        {
            return false;
        }
        let ratio = rate / source_rate;
        let size = (input.len() as f32 * ratio).ceil() as usize;
        let len = size.clamp(1, TAPS);
        let mut taps = [0.0; TAPS];
        resample(input, ratio, &mut taps[..len]);
        if size > TAPS {
            for (i, x) in taps.iter_mut().rev().take(BLOCK).enumerate() {
                *x *= i as f32 / BLOCK as f32;
            }
        }

        // Match the guitar midrange and cap resonances at twice unity gain.
        for (c, &x) in fft.scratch.iter_mut().zip(&taps) {
            *c = Complex { re: x, im: 0.0 };
        }
        fft.transform(TAPS, false);
        let power = |c: &Complex| c.re * c.re + c.im * c.im;
        let peak = fft.scratch[..=TAPS / 2]
            .iter()
            .map(power)
            .fold(0.0, f32::max)
            .sqrt();
        if peak < 1e-7 || !peak.is_finite() {
            return false;
        }
        let lower = (1000.0 * TAPS as f32 / rate).ceil() as usize;
        let upper = (3000.0 * TAPS as f32 / rate).floor() as usize;
        let mids = &fft.scratch[lower..=upper];
        let rms =
            (mids.iter().map(power).map(f64::from).sum::<f64>() / mids.len() as f64).sqrt() as f32;
        let gain = rms.max(peak * 0.5).recip();
        for (y, x) in self.taps.iter_mut().zip(taps) {
            *y = x * gain;
        }
        self.len = len;
        true
    }
}

// A bank of tracks normally shares one sample rate. Prepare both built-in
// responses once per rate, before the first audio block.
thread_local! {
    static BUNDLED: RefCell<Option<(f32, Rc<[Response; 2]>)>> = const { RefCell::new(None) };
}

fn bundled(rate: f32, fft: &mut Fourier) -> Rc<[Response; 2]> {
    BUNDLED.with_borrow_mut(|cache| {
        if let Some((cached_rate, responses)) = cache {
            if *cached_rate == rate {
                return Rc::clone(responses);
            }
        }
        let responses = Rc::new([&ir::VINTAGE_30, &ir::GREENBACK].map(|samples| {
            let mut response = Response::new();
            response.prepare(samples, ir::RATE, rate, fft);
            response
        }));
        *cache = Some((rate, Rc::clone(&responses)));
        responses
    })
}

struct Kernel {
    head: [f32; BLOCK],
    spectra: Vec<Spectrum>,
    count: usize,
    tail: [f32; BLOCK],
}

impl Kernel {
    fn new() -> Self {
        let mut head = [0.0; BLOCK];
        head[0] = 1.0;
        Self {
            head,
            spectra: vec![[Complex::default(); BINS]; PARTITIONS],
            count: 0,
            tail: [0.0; BLOCK],
        }
    }

    fn prepare(&mut self, response: &Response, fft: &mut Fourier) {
        self.head.copy_from_slice(&response.taps[..BLOCK]);
        self.count = response.len.div_ceil(BLOCK).saturating_sub(1);
        for (part, spectrum) in response.taps[BLOCK..]
            .as_chunks::<BLOCK>()
            .0
            .iter()
            .zip(&mut self.spectra[..self.count])
        {
            fft.forward(part, spectrum);
        }
    }

    fn update_tail(&mut self, ring: &[Spectrum], newest: usize, fft: &mut Fourier) {
        if self.count == 0 {
            self.tail.fill(0.0);
            return;
        }
        fft.scratch[..BINS].fill(Complex::default());
        for (i, spectrum) in self.spectra[..self.count].iter().enumerate() {
            let input = &ring[(newest + PARTITIONS - i) % PARTITIONS];
            for ((sum, &x), &h) in fft.scratch.iter_mut().zip(input).zip(spectrum) {
                let product = x.mul(h);
                sum.re += product.re;
                sum.im += product.im;
            }
        }
        fft.inverse_tail(&mut self.tail);
    }

    fn sample(&self, history: &[f32], position: usize) -> f32 {
        let direct: f32 = self
            .head
            .iter()
            .zip(history.iter().rev())
            .map(|(&h, &x)| h * x)
            .sum();
        direct + self.tail[position]
    }

    // A second edit during a crossfade starts from the exact current response.
    fn blend(&mut self, other: &Self, amount: f32) {
        let mix = |x: &mut f32, y: f32| *x += amount * (y - *x);
        for (x, y) in self.head.iter_mut().zip(other.head) {
            mix(x, y);
        }
        for (x, y) in self.tail.iter_mut().zip(other.tail) {
            mix(x, y);
        }
        for i in 0..self.count.max(other.count) {
            for (x, &y) in self.spectra[i].iter_mut().zip(&other.spectra[i]) {
                if i >= self.count {
                    *x = Complex::default();
                }
                let y = if i < other.count {
                    y
                } else {
                    Complex::default()
                };
                mix(&mut x.re, y.re);
                mix(&mut x.im, y.im);
            }
        }
        self.count = self.count.max(other.count);
    }
}

pub struct Cabinet {
    rate: f32,
    choice: u32,
    active: Kernel,
    pending: Kernel,
    fade: f32,
    step: f32,
    started: bool,
    bundled: Rc<[Response; 2]>,
    custom: Response,
    fft: Fourier,
    history: [f32; FFT],
    ring: Vec<Spectrum>,
    newest: usize,
    position: usize,
    remaining: usize,
}

impl Cabinet {
    pub fn new(rate: f32) -> Self {
        let rate = if (8000.0..=192000.0).contains(&rate) {
            rate
        } else {
            48000.0
        };
        let mut fft = Fourier::new();
        Self {
            rate,
            choice: 0,
            active: Kernel::new(),
            pending: Kernel::new(),
            fade: 1.0,
            step: 1.0 / (0.008 * rate),
            started: false,
            bundled: bundled(rate, &mut fft),
            custom: Response::new(),
            fft,
            history: [0.0; FFT],
            ring: vec![[Complex::default(); BINS]; PARTITIONS],
            newest: 0,
            position: 0,
            remaining: 0,
        }
    }

    pub fn load(&mut self, samples: &[f32], source_rate: f32) -> bool {
        if !self
            .custom
            .prepare(samples, source_rate, self.rate, &mut self.fft)
        {
            return false;
        }
        if self.choice == 4 {
            self.change();
        }
        true
    }

    pub fn set(&mut self, choice: u32) {
        let choice = if matches!(choice, 2..=4) { choice } else { 0 };
        if choice != self.choice {
            self.choice = choice;
            self.change();
        }
    }

    fn change(&mut self) {
        if self.fade < 1.0 {
            self.active.blend(&self.pending, self.fade);
        }
        if self.choice >= 2 {
            let response = match self.choice {
                3 => &self.bundled[1],
                4 if self.custom.len > 0 => &self.custom,
                _ => &self.bundled[0],
            };
            self.pending.prepare(response, &mut self.fft);
        } else {
            self.pending.head.fill(0.0);
            self.pending.head[0] = 1.0;
            self.pending.count = 0;
        }
        if self.remaining > 0 {
            self.pending
                .update_tail(&self.ring, self.newest, &mut self.fft);
        }
        if self.started {
            self.fade = 0.0;
        } else {
            self.finish_change();
        }
    }

    fn finish_change(&mut self) {
        std::mem::swap(&mut self.active, &mut self.pending);
        self.fade = 1.0;
    }

    pub fn clear(&mut self) {
        if self.fade < 1.0 {
            self.finish_change();
        }
        self.started = false;
        self.clear_history();
    }

    fn clear_history(&mut self) {
        self.remaining = 0;
        self.history.fill(0.0);
        self.ring.fill([Complex::default(); BINS]);
        self.active.tail.fill(0.0);
        self.pending.tail.fill(0.0);
        self.position = 0;
        self.newest = 0;
    }

    pub fn process(&mut self, x: f32) -> f32 {
        let x = if x.is_finite() {
            x.clamp(-8.0, 8.0)
        } else {
            0.0
        };
        self.started = true;
        if self.choice == 0 && self.fade == 1.0 {
            return x;
        }
        // Keep the full history even with a short IR. A new, longer IR can
        // still use earlier input when the user changes cabinets mid-tail.
        if x.abs() >= 1e-18 {
            self.remaining = TAPS;
        } else if self.remaining > 0 {
            self.remaining -= 1;
            if self.remaining == 0 {
                self.clear_history();
            }
        }
        if self.remaining == 0 {
            if self.fade < 1.0 {
                self.fade += self.step;
                if self.fade >= 1.0 {
                    self.finish_change();
                }
            }
            return 0.0;
        }
        let p = self.position;
        self.history[BLOCK + p] = x;
        let history = &self.history[p + 1..=BLOCK + p];
        let mut y = self.active.sample(history, p);
        if self.fade < 1.0 {
            self.fade = (self.fade + self.step).min(1.0);
            y += self.fade * (self.pending.sample(history, p) - y);
            if self.fade == 1.0 {
                self.finish_change();
                if self.choice == 0 {
                    self.clear_history();
                    return x;
                }
            }
        }
        self.position += 1;
        if self.position == BLOCK {
            self.newest = (self.newest + 1) % PARTITIONS;
            self.fft.forward(&self.history, &mut self.ring[self.newest]);
            self.active
                .update_tail(&self.ring, self.newest, &mut self.fft);
            if self.fade < 1.0 {
                self.pending
                    .update_tail(&self.ring, self.newest, &mut self.fft);
            }
            self.history.copy_within(BLOCK.., 0);
            self.position = 0;
        }
        y.clamp(-8.0, 8.0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sleep_preserves_history_for_a_longer_response_and_wakes_cleanly() {
        let mut cabinet = Cabinet::new(48000.0);
        assert!(cabinet.load(&[1.0], 48000.0));
        cabinet.set(4);
        assert_eq!(cabinet.process(1.0), 1.0);
        for _ in 1..3000 {
            cabinet.process(0.0);
        }
        let mut long = [0.0; TAPS];
        long[TAPS - 1] = 1.0;
        assert!(cabinet.load(&long, 48000.0));
        for _ in 3000..TAPS - 1 {
            assert!(cabinet.process(0.0).abs() < 1e-6);
        }
        assert!((cabinet.process(0.0) - 1.0).abs() < 1e-6);
        assert_eq!(cabinet.process(0.0), 0.0);
        assert_eq!(cabinet.remaining, 0);
        cabinet.set(2);
        for _ in 0..800 {
            assert_eq!(cabinet.process(0.0), 0.0);
        }
        assert_eq!(cabinet.position, 0);
        assert_eq!(cabinet.fade, 1.0);
        let mut fresh = Cabinet::new(48000.0);
        fresh.set(2);
        for i in 0..TAPS {
            let x = if i == 0 { 1.0 } else { 0.0 };
            assert_eq!(cabinet.process(x), fresh.process(x));
        }
    }

    #[test]
    fn bundled_cabinets_have_distinct_matched_responses() {
        for rate in [44100.0, 48000.0] {
            let mut cabinet = Cabinet::new(rate);
            let impulse = |cabinet: &mut Cabinet, choice| {
                cabinet.set(choice);
                cabinet.clear();
                (0..TAPS)
                    .map(|i| cabinet.process(if i == 0 { 1.0 } else { 0.0 }))
                    .collect::<Vec<_>>()
            };
            let a = impulse(&mut cabinet, 2);
            let b = impulse(&mut cabinet, 3);
            assert_ne!(a, b);
            assert_eq!(a, impulse(&mut cabinet, 4));
            for (output, response) in [a, b].iter().zip(cabinet.bundled.iter()) {
                for (x, y) in output.iter().zip(&response.taps) {
                    assert!((x - y).abs() < 1e-6);
                }
                let mut fft = Fourier::new();
                for (c, &x) in fft.scratch.iter_mut().zip(output) {
                    c.re = x;
                }
                fft.transform(TAPS, false);
                let gain = |hz: f32| {
                    let c = fft.scratch[(hz * TAPS as f32 / rate).round() as usize];
                    c.re.hypot(c.im)
                };
                assert!(gain(2000.0) > 0.6 && gain(2000.0) < 1.4);
                assert!(gain(12000.0) < 0.15);
            }
        }
    }

    #[test]
    fn matches_direct_convolution_across_partition_boundaries() {
        let mut cabinet = Cabinet::new(48000.0);
        let ir: Vec<f32> = (0..TAPS).map(|i| (i as f32 * 0.53).sin()).collect();
        assert!(cabinet.load(&ir, 48000.0));
        cabinet.set(4);
        let taps = cabinet.custom.taps.clone();
        let input: Vec<f32> = (0..(TAPS + 201)).map(|i| (i as f32 * 0.51).cos()).collect();
        let mut position = 0;
        for block in input.chunks(73) {
            for &x in block {
                let expected: f32 = input[..=position]
                    .iter()
                    .rev()
                    .zip(&taps)
                    .map(|(x, h)| x * h)
                    .sum();
                let actual = cabinet.process(x);
                assert!(
                    (actual - expected).abs() < 2e-5,
                    "sample {position}: {actual} vs {expected}"
                );
                position += 1;
            }
        }
    }

    #[test]
    fn preserves_impulse_time_and_normalizes_gain() {
        for (rate, source_rate, expected) in [(48000.0, 44100.0, 480), (44100.0, 48000.0, 441)] {
            let mut cabinet = Cabinet::new(rate);
            let mut ir = vec![0.0; 1024];
            ir[(source_rate / 100.0) as usize] = 0.025;
            assert!(cabinet.load(&ir, source_rate));
            cabinet.set(4);
            let output: Vec<_> = (0..1024)
                .map(|i| cabinet.process(if i == 0 { 1.0 } else { 0.0 }))
                .collect();
            let (index, &peak) = output
                .iter()
                .enumerate()
                .max_by(|a, b| a.1.total_cmp(b.1))
                .unwrap();
            assert_eq!(index, expected);
            assert!(peak > 0.8 && peak <= 1.001);
        }
    }

    #[test]
    fn invalid_loads_preserve_the_active_filter() {
        let mut cabinet = Cabinet::new(48000.0);
        assert!(cabinet.load(&[-0.1], 48000.0));
        cabinet.set(4);
        for invalid in [
            &[][..],
            &[0.0],
            &[f32::NAN],
            &[f32::INFINITY],
            &[f32::MAX],
            &[1.0; MAX_INPUT + 1],
        ] {
            assert!(!cabinet.load(invalid, 48000.0));
        }
        assert!(!cabinet.load(&[1.0], 0.0));
        assert_eq!(cabinet.process(0.5), -0.5);
        assert_eq!(cabinet.process(f32::NAN), 0.0);
        assert!(cabinet.process(f32::MAX).abs() <= 8.0);
    }

    #[test]
    fn interrupted_crossfade_and_clear() {
        let mut cabinet = Cabinet::new(48000.0);
        assert!(cabinet.load(&[1.0], 48000.0));
        cabinet.set(4);
        assert_eq!(cabinet.process(1.0), 1.0);
        assert!(cabinet.load(&[-1.0], 48000.0));
        let mut previous = 1.0;
        for i in 0..512 {
            if i == 99 {
                assert!(cabinet.load(&[1.0], 48000.0));
            }
            let y = cabinet.process(1.0);
            assert!((y - previous).abs() < 0.006);
            previous = y;
        }
        assert_eq!(previous, 1.0);
        let mut ir = vec![0.0; 1024];
        ir[400] = 1.0;
        assert!(cabinet.load(&ir, 48000.0));
        cabinet.clear();
        for _ in 0..256 {
            cabinet.process(1.0);
        }
        cabinet.clear();
        for _ in 0..1024 {
            assert_eq!(cabinet.process(0.0), 0.0);
        }
    }
}
