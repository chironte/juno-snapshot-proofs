# Historical `starknet_getStorageProof` via `db.Snapshotter` Ring Buffer

**Maintained by:** Chironte Labs (based on [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1`, Apache-2.0 License)  
**Target Use Case:** STRK20 privacy pool proving (`currentBlock - 10`) on pruned, low-resource Juno nodes without full archival state.

---

## 1. Problem Statement: Juno `v0.17.1` & STRK20 Compatibility

The Starknet Privacy Pool (STRK20) requires generating client-side or prover-side ZK proofs against a **mature L2 block** (`currentBlock - 10`) to avoid short-chain reorganizations and ensure note maturity. During proof generation, `starknet_transaction_prover` queries `starknet_getStorageProof` with `block_id: { block_number: head - 10 }`.

In upstream **Juno `v0.17.1`**:
- Under the default `deprecatedStateBackend` (especially with `--prune-mode` enabled for 5-day retention on compact SSDs), `TrieStateAtBlockNumber(blockNumber)` only serves `blockNumber == chainHeight` (head).
- Any `starknet_getStorageProof` query for `head - 1` or `head - 10` fails with:
  ```json
  { "code": 42, "message": "the node doesn't support storage proofs for blocks that are too far in the past" }
  ```
- Switching to `--new-state` requires full resyncing and significantly larger storage footprints on existing production nodes.

---

## 2. Architecture: Bounded `db.Snapshotter` Ring Buffer

Instead of storing full archival trie history on disk or resyncing the database, Chironte Juno introduces a **bounded, in-memory ring buffer of Pebble point-in-time snapshots** (`stateSnapshotRing`) inside `blockchain/statebackend`.

```
  Store() / Finalise() ──▶ stateSnapshotRing.Capture(blockNumber, db)
                              │
                              ├─ Creates db.Snapshot (O(1) Pebble sequence-number view)
                              ├─ Evicts oldest entry when len(order) > window
                              └─ Retires evicted entry (closes only when refs == 0)

  RevertHead() ──────────▶ stateSnapshotRing.RetireFrom(revertedBlockNumber)
                              └─ Invalidates & retires rolled-back blocks

  TrieStateAtBlockNumber(N)
    ├─ N == head ────────▶ live IndexedBatch (upstream path)
    └─ N in ring ────────▶ stateSnapshotRing.Acquire(N)
                              ├─ Increments atomic refcount
                              ├─ Wraps db.Snapshot in readOnlySnapshotBatch
                              └─ Returns closer() that decrements refs & closes if retired
```

### Key Design Properties

1. **Zero Disk Duplication / Zero Resync:**  
   Pebble `db.Snapshot` pins a lightweight sequence number in memory without copying SSTables. Existing `--prune-mode=21600 --prune-min-age=120h` databases work as-is.
2. **Thread Safety & Reference Counting:**  
   `stateSnapshotRing` uses `sync.RWMutex` for map/order updates and `atomic.Int32` (`refs`) + `atomic.Bool` (`retired`, `closed`) per `snapshotEntry`. An in-flight RPC `starknet_getStorageProof` read never observes a closed snapshot even if new blocks evict that height mid-request.
3. **Read-Only Adapter (`readOnlySnapshotBatch`):**  
   `deprecatedstate.New` accepts `db.IndexedBatch`. `readOnlySnapshotBatch` adapts `db.Snapshot` to `db.IndexedBatch` while rejecting any write (`Put`, `Delete`, `DeleteRange`, `Write`) and delegating lifecycle closing strictly to the refcounted `closer`.
4. **Reorg Safety (`RevertHead`):**  
   When the node reverts head blocks during a reorganization, `RetireFrom(minBlock)` immediately removes and retires all snapshots `>= minBlock`, preventing stale fork state from being served.
5. **Clean Shutdown (`Close`):**  
   `Node.Run` calls `blockchain.Close()` -> `deprecatedStateBackend.Close()` -> `stateSnapshotRing.Close()` before `db.Close()`, ensuring zero Pebble `leaked snapshots` errors on restart.
6. **Upstream-Safe Opt-In Flag (`--rpc-storage-proof-window`):**  
   Default is **`0`** (preserves 100% upstream Juno `v0.17.1` behavior when omitted). Pass `--rpc-storage-proof-window=32` to retain the last 32 blocks (~3x the STRK20 `head - 10` requirement). Outside the window, Juno still returns standard JSON-RPC error `code: 42`.

---

## 3. Build Instructions (Off-Node Compilation)

### Prerequisites
- Linux `amd64` (Ubuntu 24.04 tested)
- Go `1.27+` (per `go.mod`)
- Rust toolchain (`1.94.1+` with `llvm-tools` / `llvm-objcopy`)
- System packages: `make`, `gcc`, `pkg-config`, `libjemalloc-dev`, `libbz2-dev`

### Compile
```bash
# 1. Build the Cairo VM Rust static library
make -C vm/rust all

# 2. Run unit tests
go test -short ./blockchain/statebackend/... ./rpc/v10/... ./rpc/v9/...

# 3. Build the Juno binary
CGO_LDFLAGS="-ldl -lm" go build \
  -ldflags="-X main.Version=v0.17.1-chironte-snapshot-ring" \
  -o build/juno ./cmd/juno/
```

---

## 4. Installation, Configuration & Upgrade

Ensure `libjemalloc2` is installed on the target host (`apt-get install -y libjemalloc2`).

### Upgrade Existing Node (Zero Resync)
```bash
# 1. Stop node cleanly so Pebble flushes and closes without leaked handles
sudo systemctl stop juno.service

# 2. Preserve original upstream binary and unit file for instant rollback
sudo cp -a /opt/juno/juno /opt/juno/juno.v0.17.1.orig
sudo cp -a /etc/systemd/system/juno.service /etc/systemd/system/juno.service.orig

# 3. Install patched binary
sudo install -m 0755 build/juno /opt/juno/juno
/opt/juno/juno --version
```

### Systemd Flag Configuration
Add `--rpc-storage-proof-window=32` to `ExecStart` while keeping existing pruning and compression flags:
```ini
ExecStart=/opt/juno/juno \
  --network mainnet \
  --db-path /var/lib/juno/mainnet \
  --http --http-host 0.0.0.0 --http-port 6060 \
  --ws --ws-host 0.0.0.0 --ws-port 6061 \
  --eth-node <ETH_WS_URL> \
  --prune-mode=21600 --prune-min-age=120h \
  --db-compression zstd \
  --rpc-cors-enable \
  --rpc-storage-proof-window=32
```

Reload and start:
```bash
sudo systemctl daemon-reload
sudo systemctl start juno.service
```

---

## 5. Immediate Rollback Procedure

If any anomaly is observed, revert to the original upstream binary in under 10 seconds without touching the database:
```bash
sudo systemctl stop juno.service
sudo cp -a /opt/juno/juno.v0.17.1.orig /opt/juno/juno
sudo cp -a /etc/systemd/system/juno.service.orig /etc/systemd/system/juno.service
sudo systemctl daemon-reload
sudo systemctl start juno.service
```

---

## 6. Verification & Sepolia Validation Results

### Unit Tests (`-short`)
- `github.com/NethermindEth/juno/blockchain/statebackend`: **PASS** (`TestStateSnapshotRingLifecycleAndReorg`, `TestVerifyBlockSuccession`, `TestNew`)
- `github.com/NethermindEth/juno/rpc/v10`: **PASS**
- `github.com/NethermindEth/juno/rpc/v9`: **PASS**

### Live Starknet Sepolia Validation (`--rpc-storage-proof-window=32`, `--prune-mode=21600 --prune-min-age=120h`)
Tested at `HEAD = 20226166`:
- `HEAD - 0` (`20226166`): `OK` (`contracts_tree_root=0xc359f80b...`)
- `HEAD - 1` (`20226165`): `OK` (`contracts_tree_root=0x216c5ff6...`)
- `HEAD - 10` (`20226156`): `OK` (`contracts_tree_root=0x56337b46...`)
- `HEAD - 20` (`20226146`): `OK` (`contracts_tree_root=0x43afb411...`)
- `HEAD - 31` (`20226135`): `OK` (`contracts_tree_root=0x46022e63...`)
- `HEAD - 50` (`20226116`): `ERR code: 42` (*expected out-of-window behavior*)

**Measured Resource Footprint, Benchmarks & Latency on Sepolia:**
- **Process RAM (`juno`):** `446.8 MiB` initial → `~1.0 GiB` steady under load (`1.0 GiB` peak over 3.5+ hours)
- **`starknet_getStorageProof` single-call latency (`HEAD - 10`):** `0.000983s` (< 1 ms)
- **45s Concurrent Stress (24 workers, single-contract):** `154,613` requests (`3,435.8 req/s`), `0` HTTP/network errors, `p50=6.43 ms`, `p95=9.70 ms`, `p99=14.22 ms`, `0` leaked FDs (`1275 -> 1275`)
- **20s STRK20 Representative Stress (16 workers, 2 contracts + `class_hashes` + 4 storage keys):** `51,827` requests (`43,190 OK`, `8,637` expected `code: 42` out-of-window, `0` unexpected errors), `p50=6.04 ms`, `p95=9.60 ms`, `p99=13.25 ms`
- **Canonical Root Consistency (`HEAD-0`, `HEAD-10`, `HEAD-20`, `HEAD-30`):** `block_hash`, `contracts_tree_root`, `classes_tree_root`, and `state_root` matched `starknet_getStateUpdate` and `starknet_getBlockWithTxHashes` 100%
- **Disk usage (`/var/lib/juno/sepolia`):** `30 GiB / 295 GiB` (no measurable bloat)
- **STRK20 Prover Compatibility:** `starknet_transaction_prover` (`HEAD - 10`) successfully retrieved storage proofs and generated full STARK proofs without `code: 42`.
- **Reproducible verification script:** `RPC_URL=http://127.0.0.1:6060 node scripts/verify-storage-proofs.mjs`

## 7. Known Limitations

1. **Post-Restart Warm-Up Window:** `stateSnapshotRing` is an in-memory ring buffer. After every node restart, the buffer starts empty and populates as new blocks are stored via `Store()`/`Finalise()`. At ~1.7s/block, `HEAD - 10` becomes available after ~17–20 seconds and the full 32-block window after ~55 seconds. Requests for heights stored prior to the restart return `code: 42`.
2. **Pruned History Boundary:** Queries older than `--rpc-storage-proof-window` blocks continue to return JSON-RPC error `code: 42`.
3. **RAM Comparison Caveat:** Observed post-upgrade RSS reductions relative to long-running upstream processes reflect both the restart (cold caches) and normal workload; multi-week comparisons should be evaluated on steady-state processes.
