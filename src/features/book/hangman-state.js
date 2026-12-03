export function getHangmanResultTitle(room, leaderboard = []) {
  if (!room || Number(room.current_round || 0) === 0) return 'Oyun başlamadan sona erdi';
  const winner = room.winner_id
    ? leaderboard.find(player => player.user_id === room.winner_id)
    : null;
  return winner?.display_name ? '🏆 ' + winner.display_name + ' kazandı' : 'Oyun sona erdi';
}
