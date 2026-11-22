import type { SessionStatus } from '../state/session';
import { useSessionStore } from '../state/session';

export interface BootOverlayProps {
  status: SessionStatus;
}

/**
 * Boot gate.
 *
 * The only screen a player sees until an identity exists. It never blocks the
 * canvas from mounting (the scene is the background), and on failure it shows
 * the server's error code instead of a generic "something went wrong".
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
            ? (error ?? 'Lỗi không xác định')
            : 'Đang xác thực phiên, tải cấu hình và dựng cảnh 3D…'}
        </p>
        {status === 'error' ? (
          <button type="button" className="boot__retry" onClick={() => void retry()}>
            Thử lại
          </button>
        ) : (
          <div className="boot__bar" aria-hidden="true">
            <span />
          </div>
        )}
      </div>
    </div>
  );
}
