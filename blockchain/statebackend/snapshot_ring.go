// Copyright 2026 Chironte
// SPDX-License-Identifier: Apache-2.0

package statebackend

import (
	"errors"
	"sync"
	"sync/atomic"

	"github.com/NethermindEth/juno/db"
)

type snapshotEntry struct {
	blockNumber uint64
	snap        db.Snapshot
	refs        atomic.Int32
	retired     atomic.Bool
	closed      atomic.Bool
}

func (e *snapshotEntry) closeOnce() error {
	if e.closed.CompareAndSwap(false, true) {
		return e.snap.Close()
	}
	return nil
}

func (e *snapshotEntry) retire() {
	e.retired.Store(true)
	if e.refs.Load() == 0 {
		_ = e.closeOnce()
	}
}

// stateSnapshotRing maintains a bounded, thread-safe FIFO ring buffer of
// point-in-time db.Snapshot views for the most recent `window` blocks.
// Reference counting guarantees an in-flight RPC read never sees a closed snapshot.
type stateSnapshotRing struct {
	mu      sync.RWMutex
	window  uint64
	entries map[uint64]*snapshotEntry
	order   []uint64
}

func newStateSnapshotRing(window uint64) *stateSnapshotRing {
	return &stateSnapshotRing{
		window:  window,
		entries: make(map[uint64]*snapshotEntry),
	}
}

func (r *stateSnapshotRing) Capture(blockNumber uint64, database db.KeyValueStore) {
	if r == nil || r.window == 0 {
		return
	}
	snapper, ok := database.(db.Snapshotter)
	if !ok {
		return
	}
	snap := snapper.NewSnapshot()
	entry := &snapshotEntry{
		blockNumber: blockNumber,
		snap:        snap,
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	if existing, exists := r.entries[blockNumber]; exists {
		existing.retire()
		r.entries[blockNumber] = entry
		return
	}

	r.entries[blockNumber] = entry
	r.order = append(r.order, blockNumber)

	for uint64(len(r.order)) > r.window {
		oldest := r.order[0]
		r.order = r.order[1:]
		if oldEntry, found := r.entries[oldest]; found {
			delete(r.entries, oldest)
			oldEntry.retire()
		}
	}
}

func (r *stateSnapshotRing) Acquire(blockNumber uint64) (db.Snapshot, func() error, bool) {
	if r == nil || r.window == 0 {
		return nil, nil, false
	}

	r.mu.RLock()
	entry, ok := r.entries[blockNumber]
	if !ok || entry.retired.Load() {
		r.mu.RUnlock()
		return nil, nil, false
	}
	entry.refs.Add(1)
	r.mu.RUnlock()

	closer := func() error {
		if entry.refs.Add(-1) == 0 && entry.retired.Load() {
			return entry.closeOnce()
		}
		return nil
	}
	return entry.snap, closer, true
}

func (r *stateSnapshotRing) RetireFrom(minBlock uint64) {
	if r == nil || r.window == 0 {
		return
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	kept := r.order[:0]
	for _, num := range r.order {
		if num >= minBlock {
			if entry, found := r.entries[num]; found {
				delete(r.entries, num)
				entry.retire()
			}
			continue
		}
		kept = append(kept, num)
	}
	r.order = kept
}

func (r *stateSnapshotRing) Close() error {
	if r == nil {
		return nil
	}

	r.mu.Lock()
	defer r.mu.Unlock()

	for _, num := range r.order {
		if entry, found := r.entries[num]; found {
			delete(r.entries, num)
			entry.retire()
		}
	}
	r.order = nil
	return nil
}

var errReadOnlySnapshot = errors.New("read-only snapshot batch: write operations are not supported")

// readOnlySnapshotBatch adapts a read-only db.Snapshot to db.IndexedBatch
// so deprecatedstate.New can read historical trie nodes without mutating state.
type readOnlySnapshotBatch struct {
	db.Snapshot
}

func newReadOnlySnapshotBatch(snap db.Snapshot) db.IndexedBatch {
	return &readOnlySnapshotBatch{Snapshot: snap}
}

func (b *readOnlySnapshotBatch) Put(_, _ []byte) error {
	return errReadOnlySnapshot
}

func (b *readOnlySnapshotBatch) Delete(_ []byte) error {
	return errReadOnlySnapshot
}

func (b *readOnlySnapshotBatch) DeleteRange(_, _ []byte) error {
	return errReadOnlySnapshot
}

func (b *readOnlySnapshotBatch) Size() int {
	return 0
}

func (b *readOnlySnapshotBatch) Write() error {
	return errReadOnlySnapshot
}

func (b *readOnlySnapshotBatch) Close() error {
	// Snapshot lifetime is managed by stateSnapshotRing's refcounted closer.
	return nil
}
