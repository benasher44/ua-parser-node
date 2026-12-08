//! wasm32-unknown-unknown build of the ua-parser core.
//!
//! Same crate, same vendored regexes as the napi addon, so the two produce
//! identical output; `test/wasm.test.mjs` asserts that against the native
//! binding rather than trusting it.
//!
//! No WASI, no napi, no imports at all — workerd cannot load either. The ABI is
//! four exported functions plus a shared output buffer:
//!
//!   init()                    compile the regexes (call once, at module scope)
//!   alloc(len) -> ptr         host writes JSON into linear memory
//!   parse_wire(ptr, len)      JSON array of UA strings -> JSON array of rows
//!   out_ptr() -> ptr          read `parse_wire`'s return value worth of bytes
//!   dealloc(ptr, len)         free the input buffer
// The module is single-threaded by construction — wasm32-unknown-unknown has no
// threads here, and the host never holds a pointer across a call — so the
// shared output buffer is safe even though it is a `static mut`.
#![allow(static_mut_refs)]

use std::sync::OnceLock;
use ua_parser::{Extractor, Regexes};

static EXTRACTOR: OnceLock<Extractor<'static>> = OnceLock::new();

fn extractor() -> &'static Extractor<'static> {
    EXTRACTOR.get_or_init(|| {
        let regexes: Regexes =
            serde_json::from_str(include_str!("../../vendor/regexes.json")).expect("regexes.json");
        Extractor::try_from(regexes).expect("compile regexes")
    })
}

static mut OUT: Vec<u8> = Vec::new();

#[no_mangle]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut v = Vec::<u8>::with_capacity(len);
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

#[no_mangle]
pub extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    unsafe { drop(Vec::from_raw_parts(ptr, 0, len)) }
}

/// Compile the regexes now rather than on the first parse. The compile is ~90 ms
/// and belongs in module init, where the runtime's startup budget covers it,
/// not in the first request.
#[no_mangle]
pub extern "C" fn init() -> u32 {
    let _ = extractor();
    std::hint::black_box(EXTRACTOR.get().is_some()) as u32
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    unsafe { OUT.as_ptr() }
}

/// JSON array of UA strings -> JSON array of rows, positional.
///
/// Shape matches what the napi binding exposes, including major-only versions:
///   browser, browserVersion, os, osVersion, device, brand, model
#[no_mangle]
pub extern "C" fn parse_wire(ptr: *const u8, len: usize) -> usize {
    let input = unsafe { std::slice::from_raw_parts(ptr, len) };
    let uas: Vec<String> = serde_json::from_slice(input).unwrap_or_default();
    let ex = extractor();
    let out: Vec<serde_json::Value> = uas
        .iter()
        .map(|ua| {
            let (u, o, d) = ex.extract(ua.as_str());
            serde_json::json!({
                "browser": u.as_ref().map(|v| v.family.to_string()),
                "browserVersion": u.as_ref().and_then(|v| v.major.as_ref().map(|s| s.to_string())),
                "os": o.as_ref().map(|v| v.os.to_string()),
                "osVersion": o.as_ref().and_then(|v| v.major.as_ref().map(|s| s.to_string())),
                "device": d.as_ref().map(|v| v.device.to_string()),
                "brand": d.as_ref().and_then(|v| v.brand.as_ref().map(|s| s.to_string())),
                "model": d.as_ref().and_then(|v| v.model.as_ref().map(|s| s.to_string())),
            })
        })
        .collect();
    let bytes = serde_json::to_vec(&out).unwrap();
    let n = bytes.len();
    unsafe { OUT = bytes };
    n
}
