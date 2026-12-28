<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

# Chironte Juno (`v0.17.1-chironte.1`)

[![Version](https://img.shields.io/github/v/tag/chironte/juno-snapshot-proofs?label=version)](https://github.com/chironte/juno-snapshot-proofs/releases)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Go Version](https://img.shields.io/badge/Go-1.27.0-00ADD8?logo=go)](go.mod)
[![Juno Tests](https://github.com/chironte/juno-snapshot-proofs/actions/workflows/juno-test.yml/badge.svg)](https://github.com/chironte/juno-snapshot-proofs/actions/workflows/juno-test.yml)

**Historical `starknet_getStorageProof` support on pruned Starknet nodes via a bounded `db.Snapshotter` ring buffer.**

Chironte Juno (`chironte/juno-snapshot-proofs`) is a **specialized fork** of [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1` maintained by Chironte under the Apache License 2.0. It is not a separate Starknet node implementation; it preserves upstream Juno's consensus, sync, database, and RPC behavior while adding an opt-in, in-memory snapshot ring buffer for recent historical storage proofs.

> Looking for the original upstream documentation? See [README.upstream.md](README.upstream.md).

---

## 1. Overview

- **Base Upstream Release:** `NethermindEth/juno` [`v0.17.1`](https://github.com/NethermindEth/juno/releases/tag/v0.17.1)
- **Fork Release:** `v0.17.1-chironte.1` (`chironte/v0.17.1-storage-proof-snapshot-ring`)
- **Primary Purpose:** Serve historical `starknet_getStorageProof` queries (such as `currentBlock - 10` required by STRK20 ZK provers) on pruned nodes running `deprecatedStateBackend` without resyncing, disabling pruning, or switching to archival storage.
- **Default Behavior:** Disabled by default (`--rpc-storage-proof-window=0`), preserving 100% upstream `v0.17.1` behavior unless explicitly enabled.

---

## 2. Motivation

Zero-knowledge privacy pools on Starknet (such as **STRK20**) generate client-side or prover-side STARK proofs against a mature recent L2 block—typically **`currentBlock - 10`**—to avoid short-chain reorganizations and ensure note maturity. During proof generation, `starknet_transaction_prover` calls `starknet_getStorageProof` at `head - 10`.

On upstream **Juno `v0.17.1`** running `deprecatedStateBackend` with pruning enabled (for example `--prune-mode=21600 --prune-min-age=120h` on compact SSDs):

- `TrieStateAtBlockNumber(blockNumber)` only serves `blockNumber == chainHeight` (`head`).
- Querying `starknet_getStorageProof` for `head - 1` or `head - 10` fails with:

```json
{
  "code": 42,
  "message": "the node doesn't support storage proofs for blocks that are too far in the past"
}
```

- Migrating existing production nodes to `--new-state` requires full database resynchronization and larger disk footprints.

Chironte Juno resolves this gap on existing `deprecatedStateBackend` databases with zero resync and zero disk duplication.

---

## 3. Architecture

Chironte Juno introduces `stateSnapshotRing` in [`blockchain/statebackend/snapshot_ring.go`](blockchain/statebackend/snapshot_ring.go), a bounded, thread-safe FIFO ring buffer of Pebble `db.Snapshot` point-in-time views.

```mermaid
flowchart TD
    S["Store() / Finalise()"] --> C["stateSnapshotRing.Capture(blockNumber, db)"]
    C --> P["Create Pebble db.Snapshot (O(1) sequence view)"]
    C --> E["Evict oldest entry when len(order) > window"]
    E --> R1["Mark retired (close only when refs == 0)"]

    RV["RevertHead() on Reorg"] --> RF["stateSnapshotRing.RetireFrom(minBlock)"]
    RF --> R2["Invalidate and retire blocks >= minBlock"]

    Q["TrieStateAtBlockNumber(N)"] --> H{"N == head?"}
    H -- "Yes" --> LB["Live IndexedBatch (upstream path)"]
    H -- "No" --> ACQ["stateSnapshotRing.Acquire(N)"]
    ACQ --> OUT{"In ring & not retired?"}
    OUT -- "No" --> ERR["JSON-RPC error code: 42"]
    OUT -- "Yes" --> INC["Increment atomic refs; wrap in readOnlySnapshotBatch"]
    INC --> CLOSE["closer(): decrement refs; close snapshot if retired and refs == 0"]
```

### Core Mechanisms

1. **Zero Disk Duplication:** Pebble `db.Snapshot` pins a sequence number in memory without copying SSTables. Existing pruned databases (`--prune-mode=21600 --prune-min-age=120h`) are reused as-is.
2. **Thread Safety & Reference Counting:** `stateSnapshotRing` protects ring metadata (`entries`, `order`) with `sync.RWMutex` and tracks each `snapshotEntry` with `atomic.Int32` (`refs`) and `atomic.Bool` (`retired`, `closed`). Concurrent `starknet_getStorageProof` readers never observe a closed snapshot even if new blocks evict that height mid-request.
3. **Read-Only `db.IndexedBatch` Adapter (`readOnlySnapshotBatch`):** `deprecatedstate.New` expects a `db.IndexedBatch`. `readOnlySnapshotBatch` adapts `db.Snapshot` for read-only trie traversal, rejects any write operation (`Put`, `Delete`, `DeleteRange`, `Write`), and delegates lifecycle closure strictly to the refcounted `closer`.
4. **Reorganization Safety (`RevertHead`):** When a reorganization reverts blocks, `RevertHead()` invokes `RetireFrom(minBlock)`, removing and retiring all snapshots at or above the reverted height.
5. **Clean Shutdown (`Close`):** `Node.Run()` calls `Blockchain.Close()` -> `deprecatedStateBackend.Close()` -> `stateSnapshotRing.Close()` before `db.Close()`, preventing Pebble `leaked snapshots` errors on restart.

---

## 4. Getting Started

### Prerequisites

- **OS / Arch:** Linux `amd64` (Ubuntu 24.04 tested)
- **Go:** `1.27+` (matching `go.mod`)
- **Rust:** `1.94.1+` with `llvm-tools` / `llvm-objcopy`
- **System Libraries:** `make`, `gcc`, `pkg-config`, `libjemalloc-dev`, `libjemalloc2`, `libbz2-dev`

### Build from Source

```bash
# 1. Build the Cairo VM Rust static library
make -C vm/rust all

# 2. Run unit tests for modified packages
go test -short ./blockchain/statebackend/... ./rpc/v10/... ./rpc/v9/...

# 3. Compile the Juno binary
CGO_LDFLAGS="-ldl -lm" go build \
  -ldflags="-X main.Version=v0.17.1-chironte.1" \
  -o build/juno ./cmd/juno/
```

### Configuration

Enable historical storage proofs by passing `--rpc-storage-proof-window=32` (32 blocks provides >3x margin for STRK20 `head - 10` queries) alongside existing pruning flags:

```ini
ExecStart=/opt/juno/juno \
  --network sepolia \
  --db-path /var/lib/juno/sepolia \
  --http --http-host 127.0.0.1 --http-port 6060 \
  --ws --ws-host 127.0.0.1 --ws-port 6061 \
  --eth-node <ETH_WS_URL> \
  --prune-mode=21600 --prune-min-age=120h \
  --db-compression zstd \
  --rpc-storage-proof-window=32
```

For upgrade and immediate rollback instructions on existing systemd nodes, see [docs/storage-proof-snapshot-ring.md](docs/storage-proof-snapshot-ring.md).

### Verify via JSON-RPC

Query `starknet_getStorageProof` at `HEAD - 10`:

```bash
HEAD=$(curl -s -X POST http://127.0.0.1:6060 \
  -H 'Content-Type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"starknet_blockNumber","params":[]}' \
  | jq -r '.result')

TARGET=$((HEAD - 10))

curl -s -X POST http://127.0.0.1:6060 \
  -H 'Content-Type: application/json' \
  -d "{
    \"jsonrpc\": \"2.0\",
    \"id\": 1,
    \"method\": \"starknet_getStorageProof\",
    \"params\": {
      \"block_id\": { \"block_number\": $TARGET },
      \"contract_addresses\": [\"0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d\"],
      \"contracts_storage_keys\": [{
        \"contract_address\": \"0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d\",
        \"storage_keys\": [\"0x0\", \"0x1\"]
      }]
    }
  }" | jq '{block_hash: .result.global_roots.block_hash, contracts_tree_root: .result.global_roots.contracts_tree_root}'
```

Or run the reproducible verification and stress script against any local/authorized RPC endpoint:

```bash
RPC_URL=http://127.0.0.1:6060 node scripts/verify-storage-proofs.mjs
```

---

## 5. Benchmarks & Validation

### Implementation vs. Validation Status

- **Implemented:** `stateSnapshotRing`, `readOnlySnapshotBatch`, `--rpc-storage-proof-window` CLI flag (default `0`), `RetireFrom` on reorgs, `Close` shutdown wiring, unit tests (`TestStateSnapshotRingLifecycleAndReorg`), and `scripts/verify-storage-proofs.mjs`.
- **Validated:**
  - Go unit tests (`go test -short ./blockchain/statebackend/... ./rpc/v10/... ./rpc/v9/...`) passing cleanly.
  - Canonical root consistency (`global_roots.block_hash`, `contracts_tree_root`, `classes_tree_root`, and Poseidon `new_root`) across `HEAD - 0`..`HEAD - 30`, with expected `code: 42` at `HEAD - 50`.
  - Concurrent stress testing on pruned Sepolia and Mainnet nodes (`0` unexpected/HTTP errors).
  - 41+ hours of continuous 5-minute monitoring on Sepolia and Mainnet with zero OOM kills and zero FD leaks.
  - Sepolia `starknet_transaction_prover` (`HEAD - 10`) storage proof retrieval and STARK proof generation without `code: 42`.
- **Pending:**
  - Full end-to-end on-chain Sepolia `Transfer` / `Unshield` ZK transaction settlement via the client app without screening blockers (`Shield` testing on Sepolia was gated on pool screening credentials).
  - End-to-end STRK20 prover transaction test on Mainnet.

### Concurrent Throughput & Latency (`starknet_getStorageProof`)

| Network / Workload | Workers | Duration | Total Requests | Successful Proofs (`OK`) | Out-of-Window (`code: 42`) | Unexpected / HTTP Errors | Throughput | `p50` | `p95` | `p99` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** (single contract, `HEAD - 10`, local) | 24 | 45s | `154,613` | —* | —* | `0` HTTP | `3,435.8 req/s` | `6.43 ms` | `9.70 ms` | `14.22 ms` |
| **Sepolia** (STRK20: 2 contracts + class + 4 keys) | 16 | 20s | `51,827` | **`43,190`** (83.3%) | `8,637` | `0` | `2,591.4 req/s` | `6.04 ms` | `9.60 ms` | `13.25 ms` |
| **Mainnet** (STRK20: 2 contracts + class + 4 keys, TLS proxy) | 8 | 10s | `17,733` | **`14,778`** (83.3%) | `2,955` | `0` | `1,773.3 req/s` | `3.84 ms` | `8.87 ms` | `11.92 ms` |

*\*The 45s single-contract run targeted `HEAD - 10` inside the 32-block window and logged total requests and `0` HTTP errors without a separate JSON-RPC `code: 42` counter. The two STRK20 workloads intentionally mixed in-window and out-of-window block heights (~5:1 ratio) to validate both proof generation and boundary enforcement.*

### 41+ Hour Stability Monitoring (`v0.17.1-chironte.1`, `--rpc-storage-proof-window=32`)

| Network | 5m Samples | `HEAD - 10` Proof OK | `MemoryCurrent` (min / max / last) | `anon` / `file` (page cache) | `swap` / `psi_some10` / `oom_kill` | Open FDs | Disk |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Sepolia** | `512` | **`512 / 512` (100%)** | `305 / 1,806 / 1,621 MiB` | `1,293 / 302 MiB` | `3 MiB` / `0.00` / `0` | `1,314` | `31G / 295G (11%)` |
| **Mainnet** | `512` | **`511 / 512` (99.8%)*** | `209 / 3,906 / 3,494 MiB` | `1,434 / 1,949 MiB` | `6 MiB` / `0.00` / `0` | `2,467` | `112G / 216G (55%)` |

*\*The single `ERR_42` sample on Mainnet occurred at `2026-12-26T20:05:01Z` — 1 second after service restart during the ~17–20s in-memory ring-buffer warm-up window. All 511 subsequent samples (+92,200 blocks) returned `OK`.*

Full methodology and pre-release comparison tables are available in [docs/benchmarks-sepolia-mainnet.md](docs/benchmarks-sepolia-mainnet.md).

---

## 6. Limitations

1. **Post-Restart Warm-Up Window:** `stateSnapshotRing` is an in-memory ring buffer. After every node restart, the ring starts empty and populates as new blocks are stored (~1.7 s/block). `HEAD - 10` queries return `code: 42` for the first ~17–20 seconds after startup (~55 seconds for the full 32-block window), and blocks from before the restart are not retained in the ring.
2. **Pruned History Boundary:** Queries for blocks older than `--rpc-storage-proof-window` continue to return JSON-RPC error `code: 42`.
3. **Cgroup Memory Measurement Caveat:** On systemd cgroup v2, `MemoryCurrent` includes kernel page cache (`file = 1,949 MiB` on Mainnet), which the kernel reclaims automatically under memory pressure (`psi_some10 = 0.00`, `oom_kill = 0`). Observed RSS reductions immediately after a restart relative to long-running upstream processes reflect cold caches as well as normal workload.

---

## 7. Upstream Compatibility

- **Zero Upstream Behavioral Change by Default:** `--rpc-storage-proof-window` defaults to `0`, leaving upstream `v0.17.1` behavior intact when the flag is omitted.
- **Zero Dependency Drift:** `go.mod`, `go.sum`, `vm/rust/Cargo.toml`, and `vm/rust/Cargo.lock` are untouched from upstream `v0.17.1`.
- **Minimal Surface Area:** Only `blockchain`, `blockchain/statebackend`, `cmd/juno`, `node`, `rpc`, `rpc/v9`, and `rpc/v10` are modified (see [NOTICE](NOTICE) for the full file list), keeping upstream rebases straightforward.

---

## 8. Documentation

- [README.upstream.md](README.upstream.md) — Original Nethermind Juno `v0.17.1` README
- [docs/storage-proof-snapshot-ring.md](docs/storage-proof-snapshot-ring.md) — Architecture, build, upgrade, and rollback guide
- [docs/benchmarks-sepolia-mainnet.md](docs/benchmarks-sepolia-mainnet.md) — Throughput, latency, and 41+ hour stability metrics
- [CHANGELOG.md](CHANGELOG.md) — Fork changelog
- [RELEASE_NOTES_v0.17.1-chironte.1.md](RELEASE_NOTES_v0.17.1-chironte.1.md) — Release notes for `v0.17.1-chironte.1`
- [scripts/verify-storage-proofs.mjs](scripts/verify-storage-proofs.mjs) — Reproducible root-consistency & load verification script
- [NOTICE](NOTICE) — Attribution and list of Chironte-modified files
- [LICENSE](LICENSE) — Apache License 2.0

---

## 9. Credits & License

- **Upstream Project:** [NethermindEth/juno](https://github.com/NethermindEth/juno) (`v0.17.1`), created and maintained by [Nethermind](https://nethermind.io/).
- **Fork Contributions:** `Copyright 2026 Chironte` (`SPDX-License-Identifier: Apache-2.0`).
- **License:** Licensed under the **Apache License, Version 2.0**. See [LICENSE](LICENSE) and [NOTICE](NOTICE).
