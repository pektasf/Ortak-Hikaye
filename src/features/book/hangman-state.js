export function getHangmanResultTitle(room, leaderboard = []) {
  if (!room || Number(room.current_round || 0) === 0) return 'Oyun başlamadan sona erdi';
  const winner = room.winner_id
    ? leaderboard.find(player => player.user_id === room.winner_id)
    : null;
  if (winner?.display_name) return '🏆 ' + winner.display_name + ' kazandı';
  return 'Oyun erken bitirildi · Kazanan belirlenmedi';
}

export function getHangmanWinner(room, leaderboard = []) {
  if (!room?.winner_id || room.status !== 'finished' || Number(room.current_round || 0) === 0) return null;
  return leaderboard.find(player => player.user_id === room.winner_id) || null;
}

export function shouldDiscardRestoredHangmanRoom(room) {
  return room?.status === 'finished';
}
