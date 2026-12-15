"use client";

/**
 * MBY Consulting - Reusable administrative confirmation.
 *
 * Native modal dialog with accessible focus management.
 * Cancel, Escape and close never trigger a mutation.
 * The parent retains responsibility for authorization.
 */

import {
  useEffect,
  useId,
  useRef,
} from "react";

type Props = {
  title: string;
  tone?: "primary" | "danger";
  details?: { label: string; value: string }[];
  description: string;
  consequences: string[];
  warning: string;
  cancelLabel: string;
  confirmLabel: string;
  closeLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
};

export default function AdminConfirmationDialog({
  title,
  tone = "danger",
  details = [],
  description,
  consequences,
  warning,
  cancelLabel,
  confirmLabel,
  closeLabel,
  onCancel,
  onConfirm,
}: Props) {

  const dialogRef =
    useRef<HTMLDialogElement>(null);

  const cancelRef =
    useRef<HTMLButtonElement>(null);

  const resolvedRef = useRef(false);

  const titleId = useId();

  const descriptionId = useId();

  useEffect(() => {

    const dialog = dialogRef.current;

    if (!dialog) return;

    const previousFocus =
      document.activeElement;

    if (!dialog.open) {
      dialog.showModal();
    }

    cancelRef.current?.focus();

    return () => {

      if (dialog.open) {
        dialog.close();
      }

      if (
        previousFocus instanceof HTMLElement &&
        previousFocus.isConnected
      ) {
        previousFocus.focus();
      }

    };

  }, []);

  function cancel() {

    if (resolvedRef.current) return;

    resolvedRef.current = true;

    onCancel();

  }

  function confirm() {

    if (resolvedRef.current) return;

    resolvedRef.current = true;

    onConfirm();

  }

  return (

    <dialog

      ref={dialogRef}

      className="adm-confirmation-dialog"
      data-tone={tone}

      aria-labelledby={titleId}

      aria-describedby={descriptionId}

      onCancel={event => {
        event.preventDefault();
        cancel();
      }}

    >

      <div className="adm-confirmation-content">

        <header className="adm-confirmation-header">

          <div
            className="adm-confirmation-icon"
            aria-hidden="true"
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M10.3 3.8 2.5 18a2 2 0 0 0 1.7 3h15.6a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z" />
              <path d="M12 9v4" />
              <path d="M12 17h.01" />
            </svg>
          </div>

          <h2 id={titleId}>
            {title}
          </h2>

          <button
            type="button"
            className="adm-confirmation-close"
            aria-label={closeLabel}
            onClick={cancel}
          >
            <span aria-hidden="true">
              &times;
            </span>
          </button>

        </header>

        <div className="adm-confirmation-body">

          <p
            id={descriptionId}
            className="adm-confirmation-description"
          >
            {description}
          </p>

          {details.length > 0 && (
            <dl className="adm-confirmation-details">
              {details.map(({ label, value }) => (
                <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
              ))}
            </dl>
          )}
          <ul className="adm-confirmation-consequences">

            {consequences.map(item => (

              <li key={item}>
                {item}
              </li>

            ))}

          </ul>

          <p className="adm-confirmation-warning">
            {warning}
          </p>

        </div>

        <footer className="adm-confirmation-footer">

          <button
            ref={cancelRef}
            type="button"
            className="adm-confirmation-cancel"
            onClick={cancel}
          >
            {cancelLabel}
          </button>

          <button
            type="button"
            className="adm-confirmation-danger"
            onClick={confirm}
          >
            {confirmLabel}
          </button>

        </footer>

      </div>

    </dialog>

  );

}
