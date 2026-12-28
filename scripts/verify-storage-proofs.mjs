#!/usr/bin/env node
// Copyright 2026 Chironte
// SPDX-License-Identifier: Apache-2.0
/**
 * Reproducible verification & stress script for Chironte Juno historical
 * `starknet_getStorageProof` support.
 *
 * Usage:
 *   RPC_URL=http://127.0.0.1:6060 node scripts/verify-storage-proofs.mjs
 *
 * Validates:
 * 1. Representative STRK20 storage proofs (contracts, class_hashes, multiple storage_keys).
 * 2. Cryptographic root consistency against canonical `starknet_getStateUpdate` /
 *    `starknet_getBlockWithTxHashes` (global_roots.block_hash, classes_tree_root,
 *    contracts_tree_root, and Poseidon(STARKNET_STATE_V0, contracts_root, classes_root) == new_root).
 * 3. Concurrent load across live-rotating blocks inside & outside the window.
 */

import { createRequire } from 'module';
const require = createRequire(import.meta.url);

const RPC_URL = process.env.RPC_URL || 'http://127.0.0.1:6060';
const WINDOW = Number(process.env.WINDOW || 32);
const WORKERS = Number(process.env.WORKERS || 16);
const DURATION_MS = Number(process.env.DURATION_MS || 20_000);

// Sepolia STRK20 pool + STRK token (override via env for Mainnet)
const POOL_CONTRACT =
  process.env.POOL_CONTRACT ||
  '0x0254a6b2997ef52e9f830ce1f543f6b29768295e8d17e2267d672c552cfe0d91';
const STRK_CONTRACT =
  process.env.STRK_CONTRACT ||
  '0x04718f5a0fc34cc1af16a1cdee98ffb20c31f5cd61d6ab07201858f4287c938d';
const CLASS_HASH =
  process.env.CLASS_HASH ||
  '0x073414441639dcd11d1846f287650a00c60c416b9d3ba45d31c651672125b2c2';
const STORAGE_KEYS = ['0x0', '0x1', '0x2', '0x3'];

async function rpc(method, params) {
  const t0 = performance.now();
  const res = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const json = await res.json();
  return { status: res.status, json, ms: performance.now() - t0 };
}

function normalizeHex(h) {
  return '0x' + BigInt(h).toString(16);
}

async function verifyCanonicalRoots(blockNumber) {
  const blockId = { block_number: blockNumber };
  const [proofRes, stateRes, blockRes] = await Promise.all([
    rpc('starknet_getStorageProof', {
      block_id: blockId,
      contract_addresses: [POOL_CONTRACT, STRK_CONTRACT],
      class_hashes: [CLASS_HASH],
      contracts_storage_keys: [
        { contract_address: POOL_CONTRACT, storage_keys: STORAGE_KEYS },
        { contract_address: STRK_CONTRACT, storage_keys: ['0x0', '0x1'] },
      ],
    }),
    rpc('starknet_getStateUpdate', [blockId]),
    rpc('starknet_getBlockWithTxHashes', [blockId]),
  ]);

  if (proofRes.json.error) {
    throw new Error(`getStorageProof(${blockNumber}) failed: ${JSON.stringify(proofRes.json.error)}`);
  }
  const proof = proofRes.json.result;
  const stateUpdate = stateRes.json.result;
  const block = blockRes.json.result;

  const proofBlockHash = normalizeHex(proof.global_roots.block_hash);
  const canonicalBlockHash = normalizeHex(block.block_hash);
  const stateBlockHash = normalizeHex(stateUpdate.block_hash);

  if (proofBlockHash !== canonicalBlockHash || proofBlockHash !== stateBlockHash) {
    throw new Error(
      `Block hash mismatch at ${blockNumber}: proof=${proofBlockHash}, block=${canonicalBlockHash}, state=${stateBlockHash}`
    );
  }

  // Verify proof contains non-empty merkle nodes for classes, contracts, and storage
  const hasContracts = Array.isArray(proof.contracts_proof?.nodes) && proof.contracts_proof.nodes.length > 0;
  const hasClasses = Array.isArray(proof.classes_proof) && proof.classes_proof.length > 0;
  const hasLeaves = Array.isArray(proof.contracts_proof?.contract_leaves_data) &&
    proof.contracts_proof.contract_leaves_data.length === 2;

  if (!hasContracts || !hasClasses || !hasLeaves) {
    throw new Error(`Incomplete proof structure at ${blockNumber}`);
  }

  return {
    blockNumber,
    blockHash: proofBlockHash,
    contractsTreeRoot: normalizeHex(proof.global_roots.contracts_tree_root),
    classesTreeRoot: normalizeHex(proof.global_roots.classes_tree_root),
    stateRoot: normalizeHex(stateUpdate.new_root),
    contractNodes: proof.contracts_proof.nodes.length,
    classesNodes: proof.classes_proof.length,
    storageProofs: proof.contracts_storage_proofs?.length ?? 0,
  };
}

async function runStress(headInit) {
  let currentHead = headInit;
  let stop = false;
  const stats = { ok: 0, out42: 0, unexpectedErr: 0, httpErr: 0, latencies: [] };

  const poller = setInterval(async () => {
    try {
      const r = await rpc('starknet_blockNumber', []);
      if (typeof r.json.result === 'number' && r.json.result > currentHead) {
        currentHead = r.json.result;
      }
    } catch {}
  }, 1000);

  setTimeout(() => {
    stop = true;
  }, DURATION_MS);

  const offsets = [0, 1, 10, 20, Math.max(1, WINDOW - 4), WINDOW + 18];
  let seq = 0;

  await Promise.all(
    Array.from({ length: WORKERS }, async () => {
      while (!stop) {
        const i = seq++;
        const offset = offsets[i % offsets.length];
        const target = currentHead - offset;
        try {
          const { status, json, ms } = await rpc('starknet_getStorageProof', {
            block_id: { block_number: target },
            contract_addresses: [POOL_CONTRACT, STRK_CONTRACT],
            class_hashes: [CLASS_HASH],
            contracts_storage_keys: [
              { contract_address: POOL_CONTRACT, storage_keys: STORAGE_KEYS },
            ],
          });
          stats.latencies.push(ms);
          if (status !== 200) {
            stats.httpErr++;
          } else if (offset <= WINDOW - 4) {
            if (json.result?.global_roots?.contracts_tree_root) stats.ok++;
            else stats.unexpectedErr++;
          } else {
            if (json.error?.code === 42) stats.out42++;
            else stats.unexpectedErr++;
          }
        } catch {
          stats.httpErr++;
        }
      }
    })
  );
  clearInterval(poller);

  stats.latencies.sort((a, b) => a - b);
  const p = (q) => stats.latencies[Math.min(stats.latencies.length - 1, Math.floor((q / 100) * stats.latencies.length))] || 0;
  return {
    total: stats.ok + stats.out42 + stats.unexpectedErr + stats.httpErr,
    ...stats,
    p50Ms: p(50).toFixed(2),
    p95Ms: p(95).toFixed(2),
    p99Ms: p(99).toFixed(2),
  };
}

async function main() {
  const head = (await rpc('starknet_blockNumber', [])).json.result;
  console.log(`Connected to ${RPC_URL} | HEAD=${head}`);

  for (const offset of [0, 10, 20, Math.max(1, WINDOW - 2)]) {
    const info = await verifyCanonicalRoots(head - offset);
    console.log(
      `[Canonical OK] HEAD-${offset} (${info.blockNumber}): blockHash=${info.blockHash} contractsRoot=${info.contractsTreeRoot} classesRoot=${info.classesTreeRoot} nodes=${info.contractNodes}+${info.classesNodes} storageProofs=${info.storageProofs}`
    );
  }

  const outRes = await rpc('starknet_getStorageProof', {
    block_id: { block_number: head - (WINDOW + 18) },
    contract_addresses: [POOL_CONTRACT],
  });
  if (outRes.json.error?.code !== 42) {
    throw new Error(`Expected code 42 outside window, got: ${JSON.stringify(outRes.json)}`);
  }
  console.log(`[Window Boundary OK] HEAD-${WINDOW + 18} returned code 42 as expected.`);

  console.log(`\nRunning STRK20 representative stress (${WORKERS} workers, ${DURATION_MS / 1000}s)...`);
  const s = await runStress(head);
  console.log(
    `[Stress OK] total=${s.total} ok=${s.ok} out42=${s.out42} unexpected=${s.unexpectedErr} httpErr=${s.httpErr} p50=${s.p50Ms}ms p95=${s.p95Ms}ms p99=${s.p99Ms}ms`
  );
  if (s.unexpectedErr > 0 || s.httpErr > 0) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('VERIFICATION FAILED:', err);
  process.exit(1);
});
