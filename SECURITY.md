<!-- Copyright 2026 Chironte | SPDX-License-Identifier: Apache-2.0 -->

# Security Policy

This repository (`chironte/juno-snapshot-proofs`) is a specialized fork of [NethermindEth/juno](https://github.com/NethermindEth/juno) `v0.17.1`, maintained independently by **Chironte**. Chironte does not represent Nethermind.

> For Nethermind's original security policy, see [SECURITY.upstream.md](SECURITY.upstream.md).

If you discover a security vulnerability, please report it privately and do not disclose details publicly until it has been investigated and addressed.

---

## Reporting a Vulnerability

### 1. Vulnerabilities in Chironte Juno (`snapshot-ring` / fork changes)

Use one of the following verifiable channels:

- **GitHub Security Advisories (Preferred):**  
  Open a private draft advisory at [Report a vulnerability](https://github.com/chironte/juno-snapshot-proofs/security/advisories/new).
- **Direct Maintainer Contact:**  
  Email [`dev@chironte.com`](mailto:dev@chironte.com) with the subject prefix `[SECURITY] juno-snapshot-proofs` if you are unable to use GitHub Security Advisories.

Please include:
- Affected version or commit SHA (`juno --version`)
- Configuration flags (for example `--rpc-storage-proof-window`)
- Clear steps to reproduce, proof-of-concept request/code (if applicable), and potential impact (e.g., memory/FD exhaustion, snapshot leak, stale fork state, or RPC panic).

### 2. Vulnerabilities in Upstream Juno (`NethermindEth/juno`)

If the vulnerability exists in upstream Nethermind Juno components unrelated to Chironte's snapshot ring changes, please report it directly to Nethermind via [NethermindEth/juno Security Advisories](https://github.com/NethermindEth/juno/security/advisories/new) or the process documented in [SECURITY.upstream.md](SECURITY.upstream.md).
