<p align="center">
  <a href="https://github.com/NethermindEth/juno">
    <img alt="Juno Logo" height="125" src="./.github/Juno_Light.png">
  </a>
  <br>
</p>

<p align="center">
  <a href="https://pkg.go.dev/github.com/NethermindEth/juno">
    <img src="https://pkg.go.dev/badge/github.com/NethermindEth/juno.svg">
  </a>
  <a href="https://goreportcard.com/report/github.com/NethermindEth/juno">
    <img src="https://goreportcard.com/badge/github.com/NethermindEth/juno">
  </a>
  <a href="https://github.com/NethermindEth/juno/actions/workflows/juno-test.yml">
    <img src="https://github.com/NethermindEth/juno/actions/workflows/juno-test.yml/badge.svg">
  </a>
  <a href="https://codecov.io/gh/NethermindEth/juno">
    <img src="https://codecov.io/gh/NethermindEth/juno/branch/main/graph/badge.svg">
  </a>

</p>
<p align="center">
  <a href="https://discord.gg/TcHbSZ9ATd">
    <img src="https://img.shields.io/badge/Discord-5865F2?style=for-the-badge&logo=discord&logoColor=white">
  </a>
  <a href="https://twitter.com/NethermindStark">
    <img src="https://img.shields.io/badge/Twitter-1DA1F2?style=for-the-badge&logo=twitter&logoColor=white">
  </a>
  <a href="https://t.me/+skAz9cUvo_AzZWM8">
    <img src="https://img.shields.io/badge/Telegram-2CA5E0?style=for-the-badge&logo=telegram&logoColor=white">
  </a>
</p>

<p align="center">
  <b>Juno</b> is a golang <a href="https://starknet.io/">Starknet</a> node implementation by <a href="https://nethermind.io/">Nethermind</a> with the aim of decentralising Starknet.
</p>

## ⚡ Chironte Juno (`v0.17.1-chironte.1` — STRK20 Snapshot Ring Edition)

<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

**Chironte Juno** (`chironte/juno-snapshot-proofs`) is an **independent fork** of [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1`, developed and maintained by **Chironte** under the **Apache License 2.0** (`LICENSE` and `NOTICE` preserved).

It adds an opt-in, bounded `db.Snapshotter` ring buffer (`--rpc-storage-proof-window=32`) so pruned, low-resource nodes running `deprecatedStateBackend` (e.g., `--prune-mode=21600 --prune-min-age=120h` or `--prune-mode=260000`) can serve historical `starknet_getStorageProof` queries for **`currentBlock - 10`** required by **STRK20** ZK provers without resyncing or disabling pruning.

- Default behavior is unchanged (`--rpc-storage-proof-window=0`).
- Enable STRK20 compatibility explicitly with `--rpc-storage-proof-window=32`.
- Zero new third-party dependencies added (`go.mod` and `vm/rust/Cargo.toml` remain identical to upstream `v0.17.1`, Apache-2.0 compatible).
- **Files added/modified by Chironte:** `blockchain/statebackend/snapshot_ring.go`, `blockchain/statebackend/snapshot_ring_test.go`, `blockchain/statebackend/deprecated.go`, `blockchain/statebackend/types.go`, `blockchain/blockchain.go`, `cmd/juno/juno.go`, `node/node.go`, `rpc/handlers.go`, `rpc/v9/{handlers,storage}.go`, `rpc/v10/{handlers,storage}.go`, `scripts/verify-storage-proofs.mjs`, `docs/`, `CHANGELOG.md`, `RELEASE_NOTES_v0.17.1-chironte.1.md`, `NOTICE`, `README.md` (see `NOTICE` for full attribution).
- See [Historical `starknet_getStorageProof` Architecture & Operations](docs/storage-proof-snapshot-ring.md), [Benchmarks & Stability Validation](docs/benchmarks-sepolia-mainnet.md), [CHANGELOG.md](CHANGELOG.md), and [RELEASE_NOTES_v0.17.1-chironte.1.md](RELEASE_NOTES_v0.17.1-chironte.1.md).

## 📚 Documentation

To know everything there is to know on how to interact with Juno, please check out the [documentation](https://juno.nethermind.io/).

To become a **Starknet Validator** follow this [guide](https://nethermindeth.github.io/starknet-staking-v2/).

## ⚙️ Installation

There are multiple ways of running Juno:

- Docker container
- Standalone binary
- From source

See [Running Juno](https://juno.nethermind.io/running-juno) for the detailed instructions on how to install and run Juno on your machine.

## 📸 Starknet Snapshots

To sync your node as fast as possible, use the provided snapshots service. Fresh snapshots are automatically uploaded once a week. See [Database Snapshots](https://juno.nethermind.io/snapshots) to get instructions on how to set Juno up and running using a recent Starknet snapshot.

## 🌐 Interacting with Juno

Juno works as gateway into Starknet and can be queried using JSON-RPC requests. Also, it allows to subscribe to real time events happening on the network and get constant updates. Read the [Interacting with Juno](https://juno.nethermind.io/json-rpc) section for more details.

## 👍 Contribute

We welcome PRs from external contributors and would love to help you get up to speed.
Let us know you're interested in the [Discord server](https://discord.gg/TcHbSZ9ATd) and we can discuss good first issues.

For more details on how to get started, check out our [contributing guidelines](https://github.com/NethermindEth/juno/blob/main/CONTRIBUTING.md).

There are also many other ways to contribute. Here are some ideas:

- Run a node.
- Add a [GitHub Star](https://github.com/NethermindEth/juno/stargazers) to the project.
- [Tweet](https://twitter.com/intent/tweet?url=https%3A%2F%2Fgithub.com%2FNethermindEth%2Fjuno&via=nethermindeth&text=Juno%20is%20Awesome%2C%20they%20are%20working%20hard%20to%20bring%20decentralization%20to%20StarkNet&hashtags=StarkNet%2CJuno%2CEthereum) about Juno.
- Add a Github issue if you find a [bug](https://github.com/NethermindEth/juno/issues/new?assignees=&labels=&template=bug_report.md&title=), or you need or want a new [feature](https://github.com/NethermindEth/juno/issues/new?assignees=&labels=&template=feature_request.md&title=).

## 📞 Contact us

For questions or feedback, please don't hesitate to reach out to us:

- [Telegram](https://t.me/StarknetJuno)
- [Discord](https://discord.com/invite/TcHbSZ9ATd)
- [X(Formerly Twitter)](https://x.com/NethermindStark)

## 🤝 Partnerships

To establish a partnership with the Juno team, or if you have any suggestion or special request, feel free to reach us
via [email](mailto:juno@nethermind.io).

## ⚠️ License

Copyright (c) 2022-present, with the following [contributors](https://github.com/NethermindEth/juno/graphs/contributors).

Juno is open-source software licensed under the [Apache-2.0 License](https://github.com/NethermindEth/juno/blob/main/LICENSE).
