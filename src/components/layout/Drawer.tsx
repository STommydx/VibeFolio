import { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

// Module-level dialog stack so Escape only dismisses the topmost dialog
const openDialogStack: string[] = [];
let bodyLockCount = 0;

function lockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  bodyLockCount += 1;
  if (bodyLockCount === 1) {
    document.body.style.overflow = 'hidden';
  }
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined') return;
  bodyLockCount = Math.max(0, bodyLockCount - 1);
  if (bodyLockCount === 0) {
    document.body.style.overflow = '';
  }
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const selector = [
    'a[href]',
    'button:not([disabled])',
    'input:not([disabled]):not([type="hidden"])',
    'select:not([disabled])',
    'textarea:not([disabled])',
    '[tabindex]:not([tabindex="-1"])',
  ].join(', ');
  return Array.from(container.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.offsetParent !== null || el.getClientRects().length > 0
  );
}

function useDialogBehavior(
  open: boolean,
  onClose: () => void,
  panelRef: React.RefObject<HTMLDivElement | null>
): void {
  const dialogId = useId();
  const onCloseRef = useRef(onClose);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    openDialogStack.push(dialogId);
    lockBodyScroll();

    // Move initial focus into the dialog cleanly
    const rafId = window.requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      if (!panel.contains(document.activeElement)) {
        const focusables = getFocusableElements(panel);
        const firstTarget = focusables[0] ?? panel;
        firstTarget.focus({ preventScroll: true });
      }
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      const topId = openDialogStack[openDialogStack.length - 1];
      if (topId !== dialogId) return;

      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab') {
        const panel = panelRef.current;
        if (!panel) return;
        const focusables = getFocusableElements(panel);
        if (focusables.length === 0) {
          event.preventDefault();
          panel.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (!first || !last) return;

        if (event.shiftKey) {
          if (document.activeElement === first || !panel.contains(document.activeElement)) {
            event.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last || !panel.contains(document.activeElement)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      document.removeEventListener('keydown', handleKeyDown, true);
      const idx = openDialogStack.lastIndexOf(dialogId);
      if (idx >= 0) openDialogStack.splice(idx, 1);
      unlockBodyScroll();

      const prev = previousFocusRef.current;
      if (prev && prev.isConnected) {
        window.requestAnimationFrame(() => {
          prev.focus({ preventScroll: true });
        });
      }
    };
  }, [open, dialogId, panelRef]);
}

export interface DrawerProps {
  open: boolean;
  title: string;
  subtitle?: string;
  width?: 'md' | 'lg';
  onClose: () => void;
  children: ReactNode;
}

export function Drawer({
  open,
  title,
  subtitle,
  width = 'md',
  onClose,
  children,
}: DrawerProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const subtitleId = useId();

  useDialogBehavior(open, onClose, panelRef);

  if (!open) return null;

  const widthClass =
    width === 'lg' ? 'w-full sm:w-[480px]' : 'w-full sm:w-[400px] lg:w-[420px]';

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-stone-900/30 backdrop-blur-[2px] vf-animate-fade"
      />

      {/* Slide-over panel */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        className={`relative z-10 h-full ${widthClass} max-w-full bg-white border-l border-stone-200 shadow-xl flex flex-col outline-none vf-animate-drawer`}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-stone-200 bg-white">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="text-[15px] font-semibold tracking-[-0.01em] text-stone-900 truncate"
            >
              {title}
            </h2>
            {subtitle && (
              <p id={subtitleId} className="mt-0.5 text-xs text-stone-500">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

export interface ModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  maxWidth?: 'md' | 'lg';
  onClose: () => void;
  children: ReactNode;
}

export function Modal({
  open,
  title,
  subtitle,
  maxWidth = 'md',
  onClose,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const subtitleId = useId();

  useDialogBehavior(open, onClose, panelRef);

  if (!open) return null;

  const maxWidthClass = maxWidth === 'lg' ? 'max-w-[680px]' : 'max-w-[520px]';

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-stone-900/35 backdrop-blur-[2px] vf-animate-fade"
      />

      {/* Centered dialog (full-width sheet on narrow mobile) */}
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitle ? subtitleId : undefined}
        tabIndex={-1}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[92vh] sm:max-h-[88vh] bg-white rounded-t-xl sm:rounded-xl border border-stone-200 shadow-2xl flex flex-col outline-none vf-animate-modal`}
      >
        <div className="shrink-0 flex items-start justify-between gap-3 px-5 py-4 border-b border-stone-200">
          <div className="min-w-0">
            <h2
              id={titleId}
              className="font-editorial text-[19px] font-semibold tracking-[-0.01em] text-stone-900"
            >
              {title}
            </h2>
            {subtitle && (
              <p id={subtitleId} className="mt-0.5 text-xs text-stone-500">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="shrink-0 inline-flex items-center justify-center w-8 h-8 rounded-md text-stone-500 hover:text-stone-900 hover:bg-stone-100 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
      </div>
    </div>
  );
}
