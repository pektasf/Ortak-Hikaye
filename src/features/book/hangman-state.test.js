import test from 'node:test';
import assert from 'node:assert/strict';
import { getHangmanResultTitle, getHangmanWinner, shouldDiscardRestoredHangmanRoom } from './hangman-state.js';

test('waiting room closed before start has no winner', () => {
  const room = { status: 'finished', current_round: 0, winner_id: null };
  const leaderboard = [{ user_id: 'one', display_name: 'Player One', score: 0 }];
  assert.equal(getHangmanResultTitle(room, leaderboard), 'Oyun başlamadan sona erdi');
  assert.equal(getHangmanWinner(room, leaderboard), null);
});

test('only the server-declared winner is shown as champion', () => {
  const room = { status: 'finished', current_round: 3, winner_id: 'two' };
  const leaderboard = [
    { user_id: 'one', display_name: 'Player One', score: 10 },
    { user_id: 'two', display_name: 'Player Two', score: 8 },
  ];
  assert.equal(getHangmanResultTitle(room, leaderboard), '🏆 Player Two kazandı');
  assert.equal(getHangmanWinner(room, leaderboard).user_id, 'two');
});

test('manually ended active game does not invent a winner from first place', () => {
  const room = { status: 'finished', current_round: 1, winner_id: null };
  const leaderboard = [{ user_id: 'one', display_name: 'Player One', score: 0 }];
  assert.equal(getHangmanResultTitle(room, leaderboard), 'Oyun erken bitirildi · Kazanan belirlenmedi');
  assert.equal(getHangmanWinner(room, leaderboard), null);
});

test('no declared winner remains no winner even when leaderboard has points', () => {
  const room = { status: 'finished', current_round: 2, winner_id: null };
  const leaderboard = [{ user_id: 'one', display_name: 'Player One', score: 12 }];
  assert.equal(getHangmanResultTitle(room, leaderboard), 'Oyun erken bitirildi · Kazanan belirlenmedi');
  assert.equal(getHangmanWinner(room, leaderboard), null);
});

test('a finished room is discarded when restoring a saved room on re-entry', () => {
  assert.equal(shouldDiscardRestoredHangmanRoom({ status: 'finished', current_round: 0, winner_id: null }), true);
  assert.equal(shouldDiscardRestoredHangmanRoom({ status: 'waiting', current_round: 0, winner_id: null }), false);
  assert.equal(shouldDiscardRestoredHangmanRoom({ status: 'running', current_round: 1, winner_id: null }), false);
  assert.equal(shouldDiscardRestoredHangmanRoom(null), false);
});

test('a waiting room never displays a winner even if stale winner_id exists', () => {
  const room = { status: 'finished', current_round: 0, winner_id: 'one' };
  const leaderboard = [{ user_id: 'one', display_name: 'Player One', score: 0 }];
  assert.equal(getHangmanResultTitle(room, leaderboard), 'Oyun başlamadan sona erdi');
  assert.equal(getHangmanWinner(room, leaderboard), null);
});
