<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

# Release Notes — `v0.17.1-chironte.1`

**Base:** [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1` (Apache License 2.0)  
**Maintainer:** Chironte (`chironte/juno-snapshot-proofs`)  
**Release Date:** 2026-12-28

---

## Summary

`v0.17.1-chironte.1` is an independent fork of Nethermind Juno `v0.17.1` maintained by Chironte. It introduces an opt-in, bounded `db.Snapshotter` ring buffer (`--rpc-storage-proof-window`) allowing pruned nodes running `deprecatedStateBackend` to serve historical `starknet_getStorageProof` queries (such as `currentBlock - 10` required by STRK20 ZK provers) without resyncing or disabling pruning.

- **Default Behavior Preserved:** `--rpc-storage-proof-window=0` by default (identical to upstream `v0.17.1`).
- **Recommended STRK20 Flag:** `--rpc-storage-proof-window=32`.
- **Zero New Dependencies:** `go.mod` and `vm/rust/Cargo.toml` are unmodified from upstream `v0.17.1` (all dependencies remain Apache-2.0 compatible).

## Validation Highlights (Sepolia & Mainnet, 41+ Hours)

- **Sepolia (`v0.17.1-chironte.1`):** `512 / 512` (`100%`) `HEAD - 10` proof checks `OK`, `0` OOM kills, `psi_some10 = 0.00`, `1,314` open FDs.
- **Mainnet (`v0.17.1-chironte.1`):** `511 / 512` `OK` (sole `ERR_42` occurred 1s post-restart during warm-up), `anon = 1,434 MiB`, `file = 1,949 MiB`, `swap = 6 MiB`, `0` OOM kills, `psi_some10 = 0.00`.
- **Concurrent Stress:** `3,435.8 req/s` (`p99 = 14.22 ms`, `0` HTTP errors) on Sepolia; `1,773.3 req/s` (`p99 = 11.92 ms`, `0` HTTP errors) on Mainnet via TLS proxy.

## Known Limitations

- **Warm-Up Window on Restart:** `stateSnapshotRing` is in-memory; after each restart, `HEAD - 10` returns `code: 42` for ~17–20s until 10 new blocks are stored.
- **Out-of-Window Queries:** Heights older than `--rpc-storage-proof-window` continue to return `code: 42`.

## Artifacts & Verification

See `SHA256SUMS` in the release assets for `juno-v0.17.1-chironte.1-linux-amd64.tar.gz`.
