//! Arithmetic mod 2^255 - 19, backed by the formally verified fiat-crypto
//! routines. 64-bit hosts use 5 x 51-bit limbs; wasm32 uses 10 x 25.5-bit limbs,
//! because wasm has no 64x64 -> 128 multiply.

#[cfg(not(target_arch = "wasm32"))]
mod backend {
    pub use fiat_crypto::curve25519_64::*;
    pub const LIMBS: usize = 5;
    pub type Limb = u64;
}
#[cfg(target_arch = "wasm32")]
mod backend {
    pub use fiat_crypto::curve25519_32::*;
    pub const LIMBS: usize = 10;
    pub type Limb = u32;
}
use backend::*;

type Tight = fiat_25519_tight_field_element;
type Loose = fiat_25519_loose_field_element;

const ZERO: [Limb; LIMBS] = [0; LIMBS];

#[derive(Clone, Copy)]
pub struct Fe(Tight);

impl Fe {
    pub fn zero() -> Self {
        Fe(fiat_25519_tight_field_element(ZERO))
    }
    pub fn one() -> Self {
        let mut limbs = ZERO;
        limbs[0] = 1;
        Fe(fiat_25519_tight_field_element(limbs))
    }
    /// Input must have bit 255 clear.
    pub fn from_bytes(b: &[u8; 32]) -> Self {
        let mut r = Self::zero();
        fiat_25519_from_bytes(&mut r.0, b);
        r
    }
    #[inline(always)]
    pub fn to_bytes(&self) -> [u8; 32] {
        let mut b = [0u8; 32];
        fiat_25519_to_bytes(&mut b, &self.0);
        b
    }
    #[inline(always)]
    pub fn loose(&self) -> Loose {
        fiat_25519_loose_field_element(self.0 .0)
    }
    #[inline(always)]
    pub fn mul(&self, o: &Fe) -> Fe {
        mul_loose(&self.loose(), &o.loose())
    }
    #[inline(always)]
    pub fn square(&self) -> Fe {
        let mut r = Self::zero();
        fiat_25519_carry_square(&mut r.0, &self.loose());
        r
    }
    /// Uncarried sum: valid only as a multiplication input.
    #[inline(always)]
    pub fn add(&self, o: &Fe) -> Loose {
        let mut l = fiat_25519_loose_field_element(ZERO);
        fiat_25519_add(&mut l, &self.0, &o.0);
        l
    }
    /// Uncarried difference: valid only as a multiplication input.
    #[inline(always)]
    pub fn sub(&self, o: &Fe) -> Loose {
        let mut l = fiat_25519_loose_field_element(ZERO);
        fiat_25519_sub(&mut l, &self.0, &o.0);
        l
    }
    /// self^(p-2)
    pub fn invert(&self) -> Fe {
        let sq = |mut x: Fe, n: usize| {
            for _ in 0..n {
                x = x.square();
            }
            x
        };
        let z2 = self.square();
        let z9 = sq(z2, 2).mul(self);
        let z11 = z9.mul(&z2);
        let z5 = z11.square().mul(&z9);
        let z10 = sq(z5, 5).mul(&z5);
        let z20 = sq(z10, 10).mul(&z10);
        let z40 = sq(z20, 20).mul(&z20);
        let z50 = sq(z40, 10).mul(&z10);
        let z100 = sq(z50, 50).mul(&z50);
        let z200 = sq(z100, 100).mul(&z100);
        let z250 = sq(z200, 50).mul(&z50);
        sq(z250, 5).mul(&z11)
    }
}

#[inline(always)]
pub fn mul_loose(a: &Loose, b: &Loose) -> Fe {
    let mut r = Fe::zero();
    fiat_25519_carry_mul(&mut r.0, a, b);
    r
}
