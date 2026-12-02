/**
 * @file src/bida/BidaPool.tsx
 * @brief Entry tab component launching ASCII 8-Ball Pool inside the Visual Studio 2026 Bida folder.
 */

import type { AuthUser } from '../../shared/types';
import type { IdeNotification } from '../components/NotificationCenter';
import { BidaWorkspace } from './BidaWorkspace';

/**
 * @brief Renders the ASCII 8-Ball Pool workspace tab.
 * @param props Optional signed-in user and notification dispatcher.
 * @return BidaWorkspace initialized to `'pool'`.
 */
export function BidaPool({
  currentUser,
  onNotify,
}: {
  readonly currentUser?: AuthUser | null;
  readonly onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}) {
  return <BidaWorkspace initialMode="pool" currentUser={currentUser} onNotify={onNotify} />;
}
