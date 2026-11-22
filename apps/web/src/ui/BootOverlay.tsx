/**
 * @file BootOverlay.tsx
 * @brief Boot gate screen rendered during session authentication and scene loading.
 * @details Displays connection and authentication feedback with actionable error guidance
 * for rate limits, network timeouts, or local environment configurations.
 */

import type { SessionStatus } from '../state/session';
import { useSessionStore } from '../state/session';

export interface BootOverlayProps {
  readonly status: SessionStatus;
}

/**
 * @brief Formats raw API and network error messages into friendly guidance.
 * @param error Raw error string from the session store.
 * @return Localized actionable explanation.
 */
function formatErrorMessage(error: string | null): string {
  if (!error) return 'Không thể kết nối đến máy chủ xác thực phiên.';
  if (error.includes('rate_limited')) {
    return 'Bạn đã gửi yêu cầu quá nhanh (Giới hạn bảo vệ 10 phiên/phút). Vui lòng đợi 30 giây rồi nhấn "Thử lại".';
  }
  if (
    error.includes('Failed to fetch') ||
    error.includes('NetworkError') ||
    error.includes('ECONNREFUSED')
  ) {
    return 'Không thể kết nối đến máy chủ API. Nếu đang mở từ localhost, hãy đảm bảo worker api đang chạy (`pnpm dev:api`), hoặc mở trực tiếp trên Cloudflare.';
  }
  return error;
}

/**
 * @brief Boot gate screen overlay.
 * @param props Component properties containing session status.
 * @return React JSX element.
 */
export function BootOverlay({ status }: BootOverlayProps) {
  const error = useSessionStore((state) => state.error);
  const retry = useSessionStore((state) => state.retry);

  return (
    <div className={`boot boot--${status}`} role="status" aria-live="polite">
      <div className="boot__card">
        <p className="boot__eyebrow">AveroVerse</p>
        <h2 className="boot__title">
          {status === 'error' ? 'Không tạo được phiên khách' : 'Đang mở khu vườn'}
        </h2>
        <p className="boot__text">
          {status === 'error'
            ? formatErrorMessage(error)
            : 'Đang xác thực phiên, tải cấu hình và dựng cảnh 3D…'}
        </p>
        {status === 'error' ? (
          <div className="boot__actions">
            <button type="button" className="boot__retry" onClick={() => void retry()}>
              Thử lại ngay
            </button>
            <a
              href="https://averoverse-api.nbk2124-z.workers.dev"
              className="boot__link"
              target="_top"
            >
              Mở bản live Cloudflare ↗
            </a>
          </div>
        ) : (
          <div className="boot__bar" aria-hidden="true">
            <span />
          </div>
        )}
      </div>
    </div>
  );
}
