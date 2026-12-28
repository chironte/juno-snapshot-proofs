<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

# Benchmarks & 41+ Hour Stability Validation (`v0.17.1-chironte.1`)

All measurements below were collected on pruned Starknet nodes running `juno` `v0.17.1-chironte.1` with `--rpc-storage-proof-window=32` and existing databases (zero resync).

> **Methodology & Confidentiality:** Internal hostnames, IPs, and API keys are omitted. Continuous 5-minute sampling reads JSON-RPC (`starknet_blockNumber`, `starknet_getStorageProof` at `HEAD - 10`), systemd cgroup v2 (`MemoryCurrent`, `memory.stat`, `memory.swap.current`, `memory.events`), `/proc/pressure/memory` (`psi_some10`), and `/proc/<pid>/fd`. Reproducible load checks can be run locally via [`scripts/verify-storage-proofs.mjs`](../scripts/verify-storage-proofs.mjs).

---

## 1. Concurrent Throughput & Latency (`starknet_getStorageProof`)

| Network / Workload | Workers | Duration | Total Requests | Successful Proofs (`OK`) | Out-of-Window (`code: 42`) | Unexpected / HTTP Errors | Throughput | `p50` | `p95` | `p99` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** (single contract, `HEAD - 10`, local) | 24 | 45s | `154,613` | —* | —* | `0` HTTP | `3,435.8 req/s` | `6.43 ms` | `9.70 ms` | `14.22 ms` |
| **Sepolia** (STRK20: 2 contracts + class + 4 keys) | 16 | 20s | `51,827` | **`43,190`** (83.3%) | `8,637` | `0` | `2,591.4 req/s` | `6.04 ms` | `9.60 ms` | `13.25 ms` |
| **Mainnet** (STRK20: 2 contracts + class + 4 keys, TLS proxy) | 8 | 10s | `17,733` | **`14,778`** (83.3%) | `2,955` | `0` | `1,773.3 req/s` | `3.84 ms` | `8.87 ms` | `11.92 ms` |

*\*The 45s single-contract run targeted `HEAD - 10` inside the 32-block window and recorded total requests and `0` HTTP errors without a separate JSON-RPC `code: 42` breakdown.*

---

## 2. Long-Term Monitoring: Pre-Release vs. Final `v0.17.1-chironte.1` (41+ Hours)

| Phase / Network | Samples (5m) | `HEAD-10` Proof OK | `MemoryCurrent` (min / max / last) | `anon` / `file` (page cache) | `swap` / `psi_some10` / `oom_kill` | Disk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** (pre-release build) | `42` | `42 / 42` (100%) | `878 / 1,353 / 1,215 MiB` | — | — | `30G / 295G` |
| **Sepolia** (`v0.17.1-chironte.1`, 41h+) | `512` | **`512 / 512` (100%)** | `305 / 1,806 / 1,621 MiB` | `1,293 / 302 MiB` | `3 MiB` / `0.00` / `0` | `31G / 295G (11%)` |
| **Mainnet** (pre-release build) | `17` | `17 / 17` (100%) | `1,478 / 2,739 / 2,739 MiB` | — | — | `111G / 216G` |
| **Mainnet** (`v0.17.1-chironte.1`, 41h+) | `512` | **`511 / 512` (99.8%)*** | `209 / 3,906 / 3,494 MiB` | `1,434 / 1,949 MiB` | `6 MiB` / `0.00` / `0` | `112G / 216G (55%)` |

*\*The single `ERR_42` sample on Mainnet occurred at `2026-12-26T20:05:01Z` — 1 second after service restart during the ~17–20s in-memory ring-buffer warm-up window. All 511 subsequent samples (41+ hours, +92,200 blocks) returned `OK`.*

- **Open File Descriptors (`41h+`):** Sepolia `1,314`, Mainnet `2,467` (zero FD leaks, limit `65,535`).
- **Sync Speed:** ~1.67–1.78 s/block, `0` lag behind head, `NO_CRITICAL_ERRORS_IN_JOURNAL`.

---

## 3. Known Limitations & Measurement Caveats

1. **Post-Restart Warm-Up Window:** Because `stateSnapshotRing` is an in-memory ring buffer, `HEAD - 10` queries return `code: 42` for the first ~17–20 seconds after a restart until 10 new blocks are stored (~55 seconds for the full 32-block window).
2. **Page Cache vs. Process Heap:** On cgroup v2 (`systemd`), `MemoryCurrent` includes kernel page cache (`file = 1,949 MiB` on Mainnet), which the kernel reclaims automatically under memory pressure (`psi_some10 = 0.00`, `oom_kill = 0`).
3. **RAM Comparison Caveat:** Lower RSS immediately following a service restart relative to multi-week upstream uptime reflects both cache reset and normal workload.
