# Changelog

All notable changes in **Chironte Juno** (fork of [NethermindEth/juno](https://github.com/NethermindEth/juno)) are documented in this file.

## [v0.17.1-chironte.1] - 2026-12-26

Based on upstream `NethermindEth/juno` `v0.17.1` (`v0.17.1-chironte-snapshot-ring`).

### Added
- **`stateSnapshotRing` (`blockchain/statebackend/snapshot_ring.go`):** Bounded, thread-safe FIFO ring buffer of Pebble `db.Snapshot` views with atomic reference counting (`refs`, `retired`, `closed`) and a read-only `db.IndexedBatch` adapter (`readOnlySnapshotBatch`).
- **CLI Flag `--rpc-storage-proof-window` (`cmd/juno/juno.go`):** Configurable historical block retention window for `starknet_getStorageProof` under `deprecatedStateBackend` (default `0` to preserve upstream behavior; `32` recommended for STRK20 `head - 10` proving).
- **Reorg & Shutdown Lifecycle:** `RevertHead()` calls `RetireFrom(blockNumber)` to invalidate rolled-back snapshots; `Node.Run()` calls `Blockchain.Close()` before `db.Close()` to prevent leaked Pebble snapshots.
- **Unit Tests:** `TestStateSnapshotRingLifecycleAndReorg` covering ring eviction, concurrent reader refcounting across eviction, reorg retirement, and clean DB closure.
- **Documentation & Verification:** Added `docs/storage-proof-snapshot-ring.md`, `CHANGELOG.md`, and reproducible verification/stress script `scripts/verify-storage-proofs.mjs`.

### Changed
- **`TrieStateAtBlockNumber` (`blockchain/statebackend/deprecated.go`):** Falls back to `snapshotRing.Acquire(blockNumber)` when `blockNumber != head`, enabling historical `starknet_getStorageProof` queries within the configured window while preserving `code: 42` outside it.
- **`rpc/v9` and `rpc/v10` storage proof handlers:** Propagate `storageProofWindow` and clean `StateCloser` handling.
