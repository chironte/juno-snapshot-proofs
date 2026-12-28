// Copyright 2026 Chironte
// SPDX-License-Identifier: Apache-2.0

package statebackend

import (
	"testing"

	"github.com/NethermindEth/juno/db"
	"github.com/NethermindEth/juno/db/pebblev2"
	"github.com/stretchr/testify/require"
)

func readSnapshotKey(t *testing.T, snap db.Snapshot, key []byte) []byte {
	t.Helper()
	var out []byte
	err := snap.Get(key, func(v []byte) error {
		out = append([]byte(nil), v...)
		return nil
	})
	require.NoError(t, err)
	return out
}

func TestStateSnapshotRingLifecycleAndReorg(t *testing.T) {
	database, err := pebblev2.New(t.TempDir())
	require.NoError(t, err)
	defer func() { require.NoError(t, database.Close()) }()

	ring := newStateSnapshotRing(4)
	defer func() { require.NoError(t, ring.Close()) }()

	for b := uint64(1); b <= 6; b++ {
		require.NoError(t, database.Put([]byte("key"), []byte{byte(b)}))
		ring.Capture(b, database)
	}

	// Blocks 1 and 2 must be evicted, 3..6 retained.
	_, _, ok := ring.Acquire(2)
	require.False(t, ok)

	snap3, close3, ok := ring.Acquire(3)
	require.True(t, ok)
	require.Equal(t, []byte{3}, readSnapshotKey(t, snap3, []byte("key")))

	// Evict block 3 while reader is still holding it; must remain readable until closer runs.
	require.NoError(t, database.Put([]byte("key"), []byte{7}))
	ring.Capture(7, database)

	require.Equal(t, []byte{3}, readSnapshotKey(t, snap3, []byte("key")))
	require.NoError(t, close3())

	// Reorg at block 6 must retire 6 and 7 while keeping 4 and 5.
	ring.RetireFrom(6)
	_, _, ok = ring.Acquire(6)
	require.False(t, ok)
	_, _, ok = ring.Acquire(7)
	require.False(t, ok)

	snap5, close5, ok := ring.Acquire(5)
	require.True(t, ok)
	require.Equal(t, []byte{5}, readSnapshotKey(t, snap5, []byte("key")))
	require.NoError(t, close5())
}
