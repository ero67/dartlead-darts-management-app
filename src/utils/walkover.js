// A walkover: a match decided without a dart thrown because one player is
// absent. Stored as a normal completed match whose result has walkover: true,
// so tables, the bracket and older apps treat it as any other win.

export const isWalkover = (match) => Boolean(match?.result?.walkover);

export function walkoverResult(match, absentId, legsToWin) {
  const isPlayer1Absent = match.player1.id === absentId;
  return {
    winner: isPlayer1Absent ? match.player2.id : match.player1.id,
    player1Legs: isPlayer1Absent ? 0 : legsToWin,
    player2Legs: isPlayer1Absent ? legsToWin : 0,
    walkover: true
  };
}

// The player's matches that are not finished and have both players known.
export function openMatchesOf(tournament, playerId) {
  // The matches row, when there is one, is newer than the bracket's copy.
  const rowById = new Map((tournament.playoffMatches || []).map((m) => [m.id, m]));
  const bracket = (tournament.playoffs?.rounds || []).flatMap((round) => round.matches || [])
    .map((m) => ({ ...m, ...rowById.get(m.id) }));
  return [...(tournament.groups || []).flatMap((g) => g.matches || []), ...bracket].filter((m) =>
    m.status !== 'completed' && m.player1 && m.player2 && (m.player1.id === playerId || m.player2.id === playerId));
}
