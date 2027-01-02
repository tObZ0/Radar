//! sealpad-grind <public point, base58> <suffix> [threads]
//! Prints a result code to paste into the Launch page. The code holds no secret.

use curve25519_dalek::edwards::CompressedEdwardsY;
use sealpad_grind::{Searcher, Target, KEYS_PER_BATCH};
use std::{
    io::Read,
    sync::atomic::{AtomicBool, AtomicU64, Ordering},
    time::{Duration, Instant},
};

const ALPHABET: &[u8; 58] = b"123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

fn encode58(bytes: &[u8]) -> String {
    let mut digits: Vec<u8> = Vec::new();
    for &b in bytes {
        let mut carry = b as u32;
        for d in digits.iter_mut() {
            carry += (*d as u32) << 8;
            *d = (carry % 58) as u8;
            carry /= 58;
        }
        while carry > 0 {
            digits.push((carry % 58) as u8);
            carry /= 58;
        }
    }
    let zeros = bytes.iter().take_while(|&&b| b == 0).count();
    std::iter::repeat('1')
        .take(zeros)
        .chain(digits.iter().rev().map(|&d| ALPHABET[d as usize] as char))
        .collect()
}

fn decode58(s: &str) -> Option<[u8; 32]> {
    let mut out = [0u8; 32];
    for c in s.bytes() {
        let mut carry = ALPHABET.iter().position(|&a| a == c)? as u32;
        for b in out.iter_mut().rev() {
            carry += *b as u32 * 58;
            *b = carry as u8;
            carry >>= 8;
        }
        if carry != 0 {
            return None;
        }
    }
    (encode58(&out) == s).then_some(out)
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let fail = |m: &str| -> ! {
        eprintln!("{m}\nusage: sealpad-grind <public point> <suffix> [threads]");
        std::process::exit(2)
    };
    if args.len() < 2 {
        fail("missing arguments");
    }
    let base = decode58(&args[0]).unwrap_or_else(|| fail("bad public point"));
    if CompressedEdwardsY(base)
        .decompress()
        .map_or(true, |p| !p.is_torsion_free())
    {
        fail("public point is not a valid Ed25519 key");
    }
    let target = Target::parse(&args[1]).unwrap_or_else(|| fail("bad suffix"));
    let threads = match args.get(2) {
        Some(t) => t
            .parse::<usize>()
            .ok()
            .filter(|&t| t > 0)
            .unwrap_or_else(|| fail("bad threads")),
        None => std::thread::available_parallelism().map_or(1, |n| n.get()),
    };
    let expected = 58f64.powi(args[1].len() as i32);

    let done = AtomicBool::new(false);
    let batches = AtomicU64::new(0);
    let began = Instant::now();
    std::thread::scope(|scope| {
        for _ in 0..threads {
            scope.spawn(|| {
                let mut start = [0u8; 32];
                std::fs::File::open("/dev/urandom")
                    .and_then(|mut f| f.read_exact(&mut start))
                    .expect("system randomness");
                let mut s = Searcher::new(base, start, target).unwrap();
                while !done.load(Ordering::Relaxed) {
                    batches.fetch_add(1, Ordering::Relaxed);
                    if let Some(f) = s.batch() {
                        if !done.swap(true, Ordering::SeqCst) {
                            eprintln!(
                                "\nfound {} in {:?}",
                                encode58(&f.public_key),
                                began.elapsed()
                            );
                            let mut code = f.offset.to_vec();
                            code.push(f.negate as u8);
                            println!("{}", encode58(&code));
                        }
                    }
                }
            });
        }
        let mut next = Instant::now() + Duration::from_secs(5);
        while !done.load(Ordering::Relaxed) {
            std::thread::sleep(Duration::from_millis(20));
            if Instant::now() >= next {
                next += Duration::from_secs(5);
                let keys = (batches.load(Ordering::Relaxed) * KEYS_PER_BATCH) as f64;
                let rate = keys / began.elapsed().as_secs_f64();
                eprint!(
                    "\r{:.1}M keys/s, {:.0}% of the average search, average {:.0}s   ",
                    rate / 1e6,
                    100.0 * keys / expected,
                    expected / rate
                );
            }
        }
    });
}
