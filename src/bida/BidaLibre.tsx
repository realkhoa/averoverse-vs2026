/**
 * @file src/bida/BidaLibre.tsx
 * @brief Entry tab component launching ASCII Carom Libre (Bida Phăng) inside the Visual Studio 2026 Bida folder.
 */

import type { AuthUser } from '../../shared/types';
import type { IdeNotification } from '../components/NotificationCenter';
import { BidaWorkspace } from './BidaWorkspace';

/**
 * @brief Renders the ASCII Carom Libre (3-ball cushion) workspace tab.
 * @param props Optional signed-in user and notification dispatcher.
 * @return BidaWorkspace initialized to `'libre'`.
 */
export function BidaLibre({
  currentUser,
  onNotify,
}: {
  readonly currentUser?: AuthUser | null;
  readonly onNotify?: (notification: Omit<IdeNotification, 'id' | 'read'>) => void;
}) {
  return <BidaWorkspace initialMode="libre" currentUser={currentUser} onNotify={onNotify} />;
}
