//! Search for an Ed25519 public key whose base58 form ends with a given suffix.
//!
//! The searcher is given only a *public* point A and looks for an offset k and a
//! sign such that `±(A + k·B)` has the wanted ending. Whoever knows the scalar a
//! with A = a·B then derives the mint key as `±(a + k) mod L`. A helper machine
//! can therefore run the search without ever being able to sign for the mint.
//!
//! Why it is fast:
//! * The last n base58 characters of a 32-byte key are the key, read as a
//!   big-endian integer, mod 58^n. No base58 encoding is needed.
//! * The integer's lowest bits are the low bits of byte 31, and the x-sign bit is
//!   bit 7 of that same byte. A point and its negative share y, so one y
//!   coordinate covers two keys.
//! * y(P±Q) share their multiplications, and one field inversion serves a batch.

mod field;

use curve25519_dalek::{
    constants::ED25519_BASEPOINT_POINT, edwards::CompressedEdwardsY, EdwardsPoint, Scalar,
};
use field::{mul_loose, Fe};

/// Points on each side of a batch centre.
const HALF: usize = 512;
/// Keys tested per batch: (2*HALF + 1) y-coordinates, two signs each.
pub const KEYS_PER_BATCH: u64 = (2 * HALF as u64 + 1) * 2;

const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
pub const MAX_SUFFIX: usize = 8;

/// A wanted ending, as a residue.
#[derive(Clone, Copy)]
pub struct Target {
    modulus: u64,
    residue: u64,
    /// Residue of the key with its sign bit cleared, if the sign bit were set.
    residue_neg: u64,
    low_mask: u8,
}

impl Target {
    pub fn parse(suffix: &str) -> Option<Target> {
        if suffix.is_empty() || suffix.len() > MAX_SUFFIX {
            return None;
        }
        let (mut modulus, mut residue) = (1u64, 0u64);
        for c in suffix.bytes() {
            let digit = ALPHABET.iter().position(|&a| a == c)? as u64;
            modulus *= 58;
            residue = residue * 58 + digit;
        }
        Some(Target {
            modulus,
            residue,
            residue_neg: (residue + modulus - 128 % modulus) % modulus,
            // 58^n is divisible by 2^n, so the key's low n bits are fixed.
            low_mask: ((1u32 << suffix.len().min(7)) - 1) as u8,
        })
    }

    /// Does y (sign bit clear) match, and with which sign bit?
    #[inline(always)]
    fn check(&self, y: &[u8; 32]) -> Option<bool> {
        let low = y[31] & self.low_mask;
        if low != self.residue as u8 & self.low_mask
            && low != self.residue_neg as u8 & self.low_mask
        {
            return None;
        }
        let m = self.modulus as u128;
        let mut r = 0u128;
        for chunk in y.chunks_exact(8) {
            r = ((r << 64) | u64::from_be_bytes(chunk.try_into().unwrap()) as u128) % m;
        }
        match r as u64 {
            r if r == self.residue => Some(false),
            r if r == self.residue_neg => Some(true),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Found {
    /// Scalar offset k.
    pub offset: [u8; 32],
    /// True if the key is -(A + k·B).
    pub negate: bool,
    pub public_key: [u8; 32],
}

struct TableEntry {
    x: Fe,
    y: Fe,
    xy: Fe,
}

fn affine(p: &EdwardsPoint) -> (Fe, Fe) {
    // dalek only exposes y (through the encoding). Two y-coordinates determine x
    // without a square root, from the addition law for y3 = y(P+B):
    //   y3 (1 - d x1 x2 y1 y2) = y1 y2 + x1 x2
    //   x1 = (y3 - y1 y2) / (x2 (1 + d y1 y2 y3))
    let b = constants();
    let y1 = decode_y(p);
    let y3 = decode_y(&(p + ED25519_BASEPOINT_POINT));
    let y1y2 = y1.mul(&b.by);
    let t = b.d.mul(&y1y2).mul(&y3);
    let den = mul_loose(&Fe::one().add(&t), &b.bx.loose());
    (mul_loose(&y3.sub(&y1y2), &den.invert().loose()), y1)
}

fn decode_y(p: &EdwardsPoint) -> Fe {
    let mut b = p.compress().to_bytes();
    b[31] &= 0x7f;
    Fe::from_bytes(&b)
}

struct Constants {
    d: Fe,
    bx: Fe,
    by: Fe,
}

fn hex_le(be_hex: &str) -> Fe {
    let mut b = [0u8; 32];
    for (i, out) in b.iter_mut().rev().enumerate() {
        *out = u8::from_str_radix(&be_hex[2 * i..2 * i + 2], 16).unwrap();
    }
    Fe::from_bytes(&b)
}

fn constants() -> Constants {
    Constants {
        d: hex_le("52036cee2b6ffe738cc740797779e89800700a4d4141d8ab75eb4dca135978a3"),
        bx: hex_le("216936d3cd6e53fec0a4e231fdd6dc5c692cc7609525a7b2c9562d608f25d51a"),
        by: hex_le("6666666666666666666666666666666666666666666666666666666666666658"),
    }
}

pub struct Searcher {
    target: Target,
    centre: EdwardsPoint,
    start: Scalar,
    batches: u64,
    step: EdwardsPoint,
    table: Vec<TableEntry>,
    dens: Vec<Fe>,
    prefix: Vec<Fe>,
}

impl Searcher {
    /// `base` is the compressed public point A. `start` is a random scalar that
    /// keeps concurrent searchers apart; it is not secret.
    pub fn new(base: [u8; 32], start: [u8; 32], target: Target) -> Option<Searcher> {
        let a = CompressedEdwardsY(base).decompress()?;
        if !a.is_torsion_free() {
            return None;
        }
        let start = Scalar::from_bytes_mod_order(start);
        let mut table = Vec::with_capacity(HALF);
        let mut q = ED25519_BASEPOINT_POINT;
        for _ in 0..HALF {
            let (x, y) = affine(&q);
            table.push(TableEntry {
                x,
                y,
                xy: x.mul(&y),
            });
            q += ED25519_BASEPOINT_POINT;
        }
        Some(Searcher {
            target,
            centre: a + EdwardsPoint::mul_base(&start),
            start,
            batches: 0,
            step: EdwardsPoint::mul_base(&Scalar::from(2 * HALF as u64 + 1)),
            table,
            dens: vec![Fe::one(); HALF],
            prefix: vec![Fe::one(); HALF],
        })
    }

    fn found(&self, delta: i64, negate: bool) -> Option<Found> {
        let magnitude = Scalar::from(delta.unsigned_abs());
        let delta_s = if delta < 0 { -magnitude } else { magnitude };
        let offset =
            self.start + Scalar::from(self.batches) * Scalar::from(2 * HALF as u64 + 1) + delta_s;
        let mut p = self.centre + EdwardsPoint::mul_base(&delta_s);
        // `negate` arrives as the wanted sign bit; compare with the point's own.
        let has = p.compress().to_bytes()[31] >> 7 == 1;
        let flip = has != negate;
        if flip {
            p = -p;
        }
        Some(Found {
            offset: offset.to_bytes(),
            negate: flip,
            public_key: p.compress().to_bytes(),
        })
    }

    /// Test KEYS_PER_BATCH keys.
    pub fn batch(&mut self) -> Option<Found> {
        let (x1, y1) = affine(&self.centre);
        if let Some(sign) = self.target.check(&y1.to_bytes()) {
            return self.found(0, sign);
        }
        let x1y1 = x1.mul(&y1);

        // y(P±Q) = (x1y1 ∓ x2y2) / (x1y2 ∓ y1x2). The product of both
        // denominators is inverted once per pair.
        let mut acc = Fe::one();
        let mut minus_plus: [(Fe, Fe); HALF] = [(Fe::zero(), Fe::zero()); HALF];
        for i in 0..HALF {
            let q = &self.table[i];
            let u = x1.mul(&q.y);
            let v = y1.mul(&q.x);
            let den = mul_loose(&u.sub(&v), &u.add(&v));
            minus_plus[i] = (u, v);
            self.dens[i] = den;
            self.prefix[i] = acc;
            acc = acc.mul(&den);
        }
        let mut inv = acc.invert();
        let mut hit = None;
        for i in (0..HALF).rev() {
            let q = &self.table[i];
            let pair_inv = inv.mul(&self.prefix[i]);
            inv = inv.mul(&self.dens[i]);
            let (u, v) = &minus_plus[i];
            // 1/(u-v) = (u+v)/den and 1/(u+v) = (u-v)/den
            let inv_plus = mul_loose(&u.add(v), &pair_inv.loose());
            let inv_minus = mul_loose(&u.sub(v), &pair_inv.loose());
            let y_plus = mul_loose(&x1y1.sub(&q.xy), &inv_plus.loose());
            let y_minus = mul_loose(&x1y1.add(&q.xy), &inv_minus.loose());
            if let Some(sign) = self.target.check(&y_plus.to_bytes()) {
                hit = Some((i as i64 + 1, sign));
            }
            if let Some(sign) = self.target.check(&y_minus.to_bytes()) {
                hit = Some((-(i as i64 + 1), sign));
            }
        }
        if let Some((delta, sign)) = hit {
            return self.found(delta, sign);
        }
        self.centre += self.step;
        self.batches += 1;
        None
    }
}

// ---- wasm interface: no bindgen, one static buffer -------------------------

#[cfg(target_arch = "wasm32")]
mod wasm {
    use super::*;
    use core::ptr::{addr_of, addr_of_mut};

    /// in:  base[32] | start[32] | suffix ascii[8]
    /// out: offset[32] | public key[32] | negate[1]
    static mut IO: [u8; 72] = [0; 72];
    static mut SEARCHER: Option<Searcher> = None;

    #[no_mangle]
    pub extern "C" fn io_ptr() -> *mut u8 {
        addr_of_mut!(IO) as *mut u8
    }

    /// Returns 1 if ready, 0 if the input was rejected.
    #[no_mangle]
    pub extern "C" fn init(suffix_len: u32) -> u32 {
        let io = unsafe { *addr_of!(IO) };
        let n = suffix_len as usize;
        let searcher = (n <= MAX_SUFFIX)
            .then(|| core::str::from_utf8(&io[64..64 + n]).ok())
            .flatten()
            .and_then(Target::parse)
            .and_then(|t| {
                Searcher::new(
                    io[..32].try_into().unwrap(),
                    io[32..64].try_into().unwrap(),
                    t,
                )
            });
        let ok = searcher.is_some();
        unsafe { *addr_of_mut!(SEARCHER) = searcher };
        ok as u32
    }

    #[no_mangle]
    pub extern "C" fn keys_per_batch() -> u32 {
        KEYS_PER_BATCH as u32
    }

    /// Returns 1 if found (result in IO), 0 if not yet, 2 if not initialised.
    #[no_mangle]
    pub extern "C" fn run(batches: u32) -> u32 {
        let Some(s) = (unsafe { (*addr_of_mut!(SEARCHER)).as_mut() }) else {
            return 2;
        };
        for _ in 0..batches {
            if let Some(f) = s.batch() {
                let io = unsafe { &mut *addr_of_mut!(IO) };
                io[..32].copy_from_slice(&f.offset);
                io[32..64].copy_from_slice(&f.public_key);
                io[64] = f.negate as u8;
                return 1;
            }
        }
        0
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn run(seed: u8, suffix: &str) -> (Scalar, Found) {
        let a = Scalar::from_bytes_mod_order([seed; 32]);
        let base = EdwardsPoint::mul_base(&a).compress().to_bytes();
        let target = Target::parse(suffix).unwrap();
        let mut s = Searcher::new(base, [seed ^ 0x5a; 32], target).unwrap();
        loop {
            if let Some(f) = s.batch() {
                return (a, f);
            }
        }
    }

    #[test]
    fn finds_endings_and_the_owner_can_derive_the_key() {
        for (i, suffix) in ["z", "1", "Ab", "zz", "11", "x9Q", "abc", "ZZZ", "1a1"]
            .iter()
            .enumerate()
        {
            for seed in 0..4u8 {
                let (a, f) = run(seed * 16 + i as u8 + 1, suffix);
                assert!(bs58::encode(f.public_key).into_string().ends_with(suffix));
                let mut key = a + Scalar::from_canonical_bytes(f.offset).unwrap();
                if f.negate {
                    key = -key;
                }
                assert_eq!(
                    EdwardsPoint::mul_base(&key).compress().to_bytes(),
                    f.public_key
                );
            }
        }
    }

    /// The batch must visit exactly the keys a naive walk visits, no more, no
    /// fewer: otherwise the search silently skips candidates.
    #[test]
    fn agrees_with_a_naive_walk() {
        for suffix in ["a", "Zk", "7t"] {
            let a = Scalar::from_bytes_mod_order([77; 32]);
            let base = EdwardsPoint::mul_base(&a);
            let start = Scalar::from_bytes_mod_order([9; 32]);
            let target = Target::parse(suffix).unwrap();
            let mut naive = 0;
            let mut fast = 0;
            let mut s =
                Searcher::new(base.compress().to_bytes(), start.to_bytes(), target).unwrap();
            let centre = base + EdwardsPoint::mul_base(&start);
            let (x1, y1) = affine(&centre);
            for i in 1..=HALF {
                for p in [
                    centre + EdwardsPoint::mul_base(&Scalar::from(i as u64)),
                    centre - EdwardsPoint::mul_base(&Scalar::from(i as u64)),
                ] {
                    for q in [p, -p] {
                        let t = bs58::encode(q.compress().to_bytes()).into_string();
                        naive += t.ends_with(suffix) as u32;
                    }
                }
                let q = &s.table[i - 1];
                let (u, v) = (x1.mul(&q.y), y1.mul(&q.x));
                let c = x1.mul(&y1);
                let yp = mul_loose(
                    &c.sub(&q.xy),
                    &mul_loose(&u.sub(&v), &Fe::one().loose()).invert().loose(),
                );
                let ym = mul_loose(
                    &c.add(&q.xy),
                    &mul_loose(&u.add(&v), &Fe::one().loose()).invert().loose(),
                );
                fast += target.check(&yp.to_bytes()).is_some() as u32;
                fast += target.check(&ym.to_bytes()).is_some() as u32;
            }
            assert!(naive > 0 || suffix.len() > 1);
            assert_eq!(naive, fast, "{suffix}");
            assert_eq!(
                s.batch().is_some(),
                naive > 0 || target.check(&y1.to_bytes()).is_some()
            );
        }
    }

    #[test]
    fn rejects_bad_input() {
        for bad in ["", "0", "O", "I", "l", "abc!", "123456789"] {
            assert!(Target::parse(bad).is_none(), "{bad}");
        }
    }
}
