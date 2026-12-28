<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

# Contributing to Chironte Juno (`chironte/juno-snapshot-proofs`)

Thank you for your interest in contributing to **Chironte Juno** (`https://github.com/chironte/juno-snapshot-proofs`), a specialized fork of [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1` maintained by **Chironte**.

> **Affiliation Note:** Chironte Juno is an independent fork maintained by Chironte under the Apache License 2.0. Chironte does not represent Nethermind, and this repository is not an official Nethermind distribution. For upstream contribution guidelines, see [CONTRIBUTING.upstream.md](CONTRIBUTING.upstream.md).

---

## Scope: Fork vs. Upstream Juno

To keep diffs minimal and upstream rebases clean, contributions are routed by scope:

- **Submit to this repository (`chironte/juno-snapshot-proofs`):**
  - Bug fixes, tests, benchmarks, or documentation related to `stateSnapshotRing`, `readOnlySnapshotBatch`, `--rpc-storage-proof-window`, snapshot lifecycle (`Capture`, `Acquire`, `RetireFrom`, `Close`), and `rpc/v9` / `rpc/v10` historical `starknet_getStorageProof` handling.
- **Submit to upstream Juno (`NethermindEth/juno`):**
  - General Starknet node features, sync, consensus, Cairo VM, P2P, pruning engine changes, or RPC methods unrelated to the snapshot ring buffer should be proposed directly at [NethermindEth/juno](https://github.com/NethermindEth/juno).

---

## Reporting Bugs

Before opening a new issue, check [existing issues](https://github.com/chironte/juno-snapshot-proofs/issues).

When opening a bug report at `https://github.com/chironte/juno-snapshot-proofs/issues/new`, please include:

1. **Version / Commit:** output of `juno --version` or commit SHA.
2. **Configuration:** relevant CLI flags (especially `--network`, `--rpc-storage-proof-window`, `--prune-mode`, `--prune-min-age`, and `--new-state` if set).
3. **Environment:** OS, architecture, Go/Rust versions (if self-built).
4. **Reproduction Steps & Logs:** exact JSON-RPC request/response or node journal logs (redact any API keys or private infrastructure details).

---

## Pull Request Procedure

1. **Discuss large changes first:** Open an issue before investing time in structural changes or new flags.
2. **Branch naming:** Use `kebab-case` with a descriptive prefix such as `fix/<name>`, `feat/<name>`, or `docs/<name>`.
3. **Minimal, focused diffs:** Keep changes scoped to the issue. Do not modify `LICENSE`, `go.mod`, `go.sum`, `vm/rust/Cargo.toml`, or `vm/rust/Cargo.lock` unless strictly required and explained.
4. **Tests required:** Include unit tests for bug fixes or behavioral changes in `blockchain/statebackend` or `rpc/v9`/`rpc/v10`.
5. **Code review responsibility:** Only submit code you have reviewed and can explain line by line.
6. **License compatibility:** All contributions are accepted under the **Apache License 2.0** (see [LICENSE](LICENSE) and [NOTICE](NOTICE)).

---

## Running Tests

### Unit Tests

Build the Cairo VM Rust dependency once, then run the unit tests for the snapshot ring and RPC storage proof packages:

```bash
# 1. Build Cairo VM Rust library
make -C vm/rust all

# 2. Run unit tests for modified packages
go test -short ./blockchain/statebackend/... ./rpc/v10/... ./rpc/v9/...
```

To run the broader upstream test suite:

```bash
go test -short ./...
```

### Live / Local RPC Verification

Against a running Juno node configured with `--rpc-storage-proof-window=32`:

```bash
RPC_URL=http://127.0.0.1:6060 node scripts/verify-storage-proofs.mjs
```

---

## Code of Conduct

Participation in this repository is governed by [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
