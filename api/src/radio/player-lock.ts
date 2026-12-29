import type { EntityManager } from 'typeorm';
import { logBuoc } from '../common/log-buoc.js';
import { PlayerState } from './player-state.entity.js';

// Khoá dòng player_state id = 1 (SELECT ... FOR UPDATE).
// Gọi ĐẦU TIÊN trong mọi transaction ghi hàng chờ.
export async function lockPlayerState(manager: EntityManager) {
  logBuoc('Khoá', 'xin khoá player_state, ai đang giữ thì phải chờ');
  const state = await manager.findOneOrFail(PlayerState, {
    where: { id: 1 },
    lock: { mode: 'pessimistic_write' },
  });
  logBuoc('Khoá', 'đã giữ khoá');
  return state;
}
