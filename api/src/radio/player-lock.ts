import type { EntityManager } from 'typeorm';
import { PlayerState } from './player-state.entity.js';

// Khoá dòng player_state id = 1 (SELECT ... FOR UPDATE).
// Gọi ĐẦU TIÊN trong mọi transaction ghi hàng chờ.
export function lockPlayerState(manager: EntityManager) {
  return manager.findOneOrFail(PlayerState, {
    where: { id: 1 },
    lock: { mode: 'pessimistic_write' },
  });
}
