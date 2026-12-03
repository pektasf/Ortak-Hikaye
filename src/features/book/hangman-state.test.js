import test from 'node:test';
import assert from 'node:assert/strict';
import { getHangmanResultTitle } from './hangman-state.js';

test('does not declare a winner when a waiting room is closed before starting', () => {
  assert.equal(getHangmanResultTitle({ current_round: 0, winner_id: null }, [
    { user_id: 'one', display_name: 'Muzaffer İzdüşen', score: 0 },
  ]), 'Oyun başlamadan sona erdi');
});

test('uses the server-declared winner instead of the first leaderboard entry', () => {
  const leaderboard = [
    { user_id: 'one', display_name: 'Player One', score: 10 },
    { user_id: 'two', display_name: 'Player Two', score: 8 },
  ];
  assert.equal(getHangmanResultTitle({ current_round: 3, winner_id: 'two' }, leaderboard), '🏆 Player Two kazandı');
});

test('does not invent a winner when the server has not declared one', () => {
  assert.equal(getHangmanResultTitle({ current_round: 2, winner_id: null }, [
    { user_id: 'one', display_name: 'Player One', score: 0 },
  ]), 'Oyun sona erdi');
});
