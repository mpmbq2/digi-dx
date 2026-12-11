import type { ComponentChildren } from "preact";
import { useEffect } from "preact/hooks";

interface OverlayProps {
  isOpen: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ComponentChildren;
  testId?: string;
  headerActions?: ComponentChildren;
}

function useEscapeClose(isOpen: boolean, onClose: () => void) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);
}

export function SlideOverDrawer({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  testId,
  headerActions,
}: OverlayProps) {
  useEscapeClose(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      class="overlay-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        class="drawer-shell"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
      >
        <div class="overlay-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p class="muted mono">{subtitle}</p>}
          </div>
          <div class="panel-actions">
            {headerActions}
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-testid={testId ? `${testId}-close` : "drawer-close"}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
        <div class="overlay-body">{children}</div>
      </aside>
    </div>
  );
}

export function ModalDialog({
  isOpen,
  title,
  subtitle,
  onClose,
  children,
  testId,
  headerActions,
}: OverlayProps) {
  useEscapeClose(isOpen, onClose);
  if (!isOpen) return null;

  return (
    <div
      class="overlay-backdrop is-modal"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        class="modal-shell"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        data-testid={testId}
      >
        <div class="overlay-header">
          <div>
            <h2>{title}</h2>
            {subtitle && <p class="muted">{subtitle}</p>}
          </div>
          <div class="panel-actions">
            {headerActions}
            <button
              type="button"
              class="btn btn-secondary btn-sm"
              data-testid={testId ? `${testId}-close` : "modal-close"}
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </div>
        <div class="overlay-body">{children}</div>
      </section>
    </div>
  );
}
