// The groups drawn before a tournament starts, while they can still be edited.
// Nothing here is saved: startTournament writes the groups after Start.

const groupOf = (groups, playerId) => groups.find((g) => g.players.some((p) => p.id === playerId));

// An emptied group is kept, so it can be filled again; startTournament skips it.
export function movePlayer(groups, playerId, toGroupId) {
  const from = groupOf(groups, playerId);
  if (!from || from.id === toGroupId || !groups.some((g) => g.id === toGroupId)) return groups;
  const player = from.players.find((p) => p.id === playerId);
  return groups.map((g) => {
    if (g === from) return { ...g, players: g.players.filter((p) => p !== player) };
    if (g.id === toGroupId) return { ...g, players: [...g.players, player] };
    return g;
  });
}

export function swapPlayers(groups, idA, idB) {
  const groupA = groupOf(groups, idA);
  const groupB = groupOf(groups, idB);
  if (!groupA || !groupB || groupA === groupB) return groups;
  const a = groupA.players.find((p) => p.id === idA);
  const b = groupB.players.find((p) => p.id === idB);
  return groups.map((g) => (g === groupA || g === groupB
    ? { ...g, players: g.players.map((p) => (p === a ? b : p === b ? a : p)) }
    : g));
}

// Brings the draw in line with the current player list and moves nobody else.
// Returns the same array when the players already match.
export function syncPlayers(groups, players) {
  const current = new Set(players.map((p) => p.id));
  const drawn = new Set(groups.flatMap((g) => g.players.map((p) => p.id)));
  const added = players.filter((p) => !drawn.has(p.id));
  if (added.length === 0 && [...drawn].every((id) => current.has(id))) return groups;

  const synced = groups.map((g) => ({ ...g, players: g.players.filter((p) => current.has(p.id)) }));
  for (const player of added) {
    // A group emptied on purpose stays empty: one player in it would block the start.
    const filled = synced.filter((g) => g.players.length > 0);
    const smallest = (filled.length > 0 ? filled : synced)
      .reduce((min, g) => (g.players.length < min.players.length ? g : min));
    smallest.players.push(player);
  }
  return synced;
}

// One player has nobody to play and would qualify for free.
export const tooSmallGroup = (groups) => groups.find((g) => g.players.length === 1);

// Up to 4 side by side; 5, 6 and 9 read better in threes.
export const sheetColumns = (count) => ([5, 6, 9].includes(count) ? 3 : Math.min(4, count));

export const matchCount = (groups) => groups.reduce((sum, g) => sum + (g.players.length * (g.players.length - 1)) / 2, 0);
