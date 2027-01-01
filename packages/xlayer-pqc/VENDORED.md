# Vendored: official X Layer PQC SDK (JavaScript)

| | |
|---|---|
| Upstream | https://github.com/okx/xlayer-sdk/tree/main/pqc/js |
| Commit | `31161954c8c279276aecb7c260dc286ca70750cb` (2026-12-15) |
| Licence | `MIT OR Apache-2.0` (declared in upstream `package.json`) |

Upstream does not publish this package to npm, so it is copied here.

`ml-dsa/`, `slh-dsa/`, `test/` and `README.md` are upstream's files. The only edit is the
vector path in `test/ml-dsa.test.js`, because the vectors live in `vectors/` here rather than
in the sibling Rust crate. `package.json` is marked private. Do not edit the library code;
to update, copy the files again and change the commit above.

`vectors/acvp_slhdsa_sha2_128s.json` is not from upstream. It is extracted from NIST's
ACVP-Server repository (see its `source` field) and is used by QRYPT's own tests.
