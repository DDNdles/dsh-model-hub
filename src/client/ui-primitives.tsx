import React, { forwardRef, useEffect, useId, useRef, type ReactNode } from 'react';

type IconProps = { size?: number };

function icon(paths: ReactNode) {
  return function Icon({ size = 16 }: IconProps) {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {paths}
      </svg>
    );
  };
}

export const IconChevronDownOutlineRegular = icon(<path d="m6 9 6 6 6-6" />);
export const IconPlusOutlineRegular = icon(<path d="M12 5v14M5 12h14" />);
export const IconSearchOutlineRegular = icon(<><circle cx="10.5" cy="10.5" r="5.5" /><path d="m15 15 4 4" /></>);
export const IconTrashOutlineRegular = icon(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5" />);
export const IconSettingsOutlineRegular = icon(<><path d="M4 7h16M4 17h16" /><circle cx="9" cy="7" r="2" fill="var(--dmh-surface)" /><circle cx="15" cy="17" r="2" fill="var(--dmh-surface)" /></>);
const CloseIcon = icon(<path d="m6 6 12 12M18 6 6 18" />);

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'ghost' | 'outline' | 'toolbar';
  size?: 'md' | 'sm';
};

export function Button({ variant = 'outline', size = 'md', className = '', type = 'button', ...props }: ButtonProps) {
  return <button {...props} type={type} className={`dmh-button dmh-button--${variant} dmh-button--${size} ${className}`} />;
}

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { icon?: ReactNode };

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ icon: leadingIcon, className = '', ...props }, ref) {
  const input = <input {...props} ref={ref} className={`dmh-input ${className}`} />;
  if (!leadingIcon) return input;
  return <span className="dmh-input-wrap"><span className="dmh-input-icon">{leadingIcon}</span>{input}</span>;
});

interface ToggleProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  label?: string;
  disabled?: boolean;
  title?: string;
}

export function Checkbox({ checked, onChange, label, ...props }: ToggleProps) {
  return (
    <label className="dmh-check">
      <input {...props} type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label ? <span>{label}</span> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label, ...props }: ToggleProps) {
  return (
    <label className="dmh-switch">
      <input {...props} type="checkbox" role="switch" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span className="dmh-switch-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

interface ModalProps {
  open: boolean;
  title: ReactNode;
  description?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  tone?: 'warning';
  className?: string;
  placement?: 'center' | 'side';
}

export function Modal({ open, title, description, closeLabel, onClose, children, footer, tone, className = '', placement = 'center' }: ModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const descriptionId = useId();

  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const previousFocus = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog
      ref={dialogRef}
      className={`dmh-dialog dmh-dialog--${placement} ${tone ? `dmh-dialog--${tone}` : ''} ${className}`}
      aria-labelledby={headingId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={(event) => { event.preventDefault(); onClose(); }}
    >
      <div className="dmh-dialog-layout">
        <header className="dmh-dialog-header">
          <div className="dmh-dialog-heading">
            <h2 id={headingId}>{title}</h2>
            {description ? <div className="dmh-dialog-description" id={descriptionId}>{description}</div> : null}
          </div>
          <Button variant="ghost" size="sm" className="dmh-icon-button" aria-label={closeLabel} onClick={onClose}>
            <CloseIcon />
          </Button>
        </header>
        <div className="dmh-dialog-content">{children}</div>
        {footer ? <footer className="dmh-dialog-footer">{footer}</footer> : null}
      </div>
    </dialog>
  );
}
