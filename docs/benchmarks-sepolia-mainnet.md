# Benchmarks & Stability Validation

All measurements below were collected on pruned Starknet nodes running `juno` `v0.17.1-chironte-snapshot-ring` with `--rpc-storage-proof-window=32` and existing databases (zero resync).

> **Note on methodology:** Internal hostnames, IPs, and API keys are omitted. Reproducible checks can be run against any local node using [`scripts/verify-storage-proofs.mjs`](../scripts/verify-storage-proofs.mjs).

---

## 1. Concurrent Throughput & Latency (`starknet_getStorageProof`)

| Network / Workload | Workers | Duration | Total Requests | Throughput | Unexpected / HTTP Errors | `p50` | `p95` | `p99` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** (single contract, local) | 24 | 45s | `154,613` | `3,435.8 req/s` | `0` HTTP | `6.43 ms` | `9.70 ms` | `14.22 ms` |
| **Sepolia** (STRK20: 2 contracts + class + 4 keys) | 16 | 20s | `51,827` | `2,591.4 req/s` | `0` (`43,190 OK`, `8,637` `code: 42` out-of-window) | `6.04 ms` | `9.60 ms` | `13.25 ms` |
| **Mainnet** (STRK20: 2 contracts + class + 4 keys, TLS proxy) | 8 | 10s | `17,733` | `1,773.3 req/s` | `0` (`14,778 OK`, `2,955` `code: 42` out-of-window) | `3.84 ms` | `8.87 ms` | `11.92 ms` |

---

## 2. Resource Footprint & Leak Checks

| Environment | Hardware Profile | Prune Config | Process RSS (`VmRSS`) | Process Swap (`VmSwap`) | Open FDs (Pre → Post Stress) | Sync Rate |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** | 8 GiB RAM, 295 GiB SSD | `--prune-mode=21600 --prune-min-age=120h` | `~1,010 MiB` (`4h 18m` uptime) | `0 kB` | `1,275 → 1,275 → 1,259` | ~1.78 s/block (0 lag) |
| **Mainnet** | 4 vCPU, 4 GiB RAM, 216 GiB SSD | `--prune-mode=260000 --db-cache-size 1024` | `753.3 MiB` (`22m` uptime) | `0 kB` | `2,419` (steady) | ~1.67 s/block (0 lag) |

*Note: On cgroup v2 (`systemd`), `memory.stat` confirms that Mainnet `memory.current` (`2.34 GiB` / `2.48 GiB` peak) is dominated by kernel page cache (`file = 1,437.6 MiB`) from SSTable reads, while actual anonymous process memory (`anon`) is `935.2 MiB` with `VmSwap = 0 kB` (`kernel = 27.6 MiB`, `slab = 25.0 MiB`). Lower RSS shortly after upgrade compared to multi-week upstream runs also reflects cache reset from the service restart rather than the patch alone.*

---

## 3. Canonical Root Consistency

Verified on both Sepolia and Mainnet at `HEAD-0`, `HEAD-10`, `HEAD-20`, and `HEAD-30`:
- `global_roots.block_hash` matched `starknet_getBlockWithTxHashes` and `starknet_getStateUpdate`.
- `contracts_proof.nodes`, `classes_proof`, and `contracts_storage_proofs` returned complete Merkle paths.
- `HEAD-50` returned standard JSON-RPC error `code: 42` (outside the 32-block snapshot window).
