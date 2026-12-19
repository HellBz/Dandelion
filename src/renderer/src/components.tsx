import React, { useEffect } from 'react';
import { useT } from './i18n';

/** Gemeinsame UI-Bausteine – von allen Views verwenden */

export function Modal(props: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
  /** false = kein Schließen über ESC/Backdrop/X (für Dialoge mit Pflichtwahl) */
  closable?: boolean;
}) {
  const t = useT();
  const closable = props.closable ?? true;
  const { onClose } = props;
  useEffect(() => {
    if (!closable) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, closable]);

  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => closable && e.target === e.currentTarget && onClose()}
    >
      <div className={`modal${props.wide ? ' wide' : ''}`}>
        <div className="modal-header">
          <div className="modal-title">{props.title}</div>
          {closable && (
            <button className="modal-close" onClick={onClose} aria-label={t('common.close')}>
              ×
            </button>
          )}
        </div>
        <div className="modal-body">{props.children}</div>
        {props.footer && <div className="modal-footer">{props.footer}</div>}
      </div>
    </div>
  );
}

export function ConfirmDialog(props: {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useT();
  return (
    <Modal
      title={props.title}
      onClose={props.onCancel}
      footer={
        <>
          <button className="btn ghost" onClick={props.onCancel}>
            {t('common.cancel')}
          </button>
          <button
            className={`btn ${props.danger ? 'danger' : 'primary'}`}
            style={props.danger ? { borderColor: 'var(--red)' } : undefined}
            onClick={props.onConfirm}
          >
            {props.confirmLabel ?? t('common.confirm')}
          </button>
        </>
      }
    >
      <p>{props.message}</p>
    </Modal>
  );
}

export function EmptyState(props: {
  icon: React.ReactNode;
  title: string;
  text: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="icon">{props.icon}</div>
      <div className="title">{props.title}</div>
      <div className="text">{props.text}</div>
      {props.action}
    </div>
  );
}

export function Badge(props: { color?: 'green' | 'red' | 'amber' | 'blue'; children: React.ReactNode }) {
  return <span className={`badge${props.color ? ' ' + props.color : ''}`}>{props.children}</span>;
}

export function Spinner() {
  return <span className="spinner" />;
}

export function Field(props: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <label>{props.label}</label>
      {props.children}
      {props.hint && <div className="hint">{props.hint}</div>}
    </div>
  );
}

/** Umschalter im Switch-Stil */
export function Toggle(props: { checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      className={`toggle${props.checked ? ' on' : ''}`}
      role="switch"
      aria-checked={props.checked}
      aria-label={props.label}
      disabled={props.disabled}
      onClick={() => props.onChange(!props.checked)}
    >
      <span className="toggle-knob" />
    </button>
  );
}

export function ErrorBox(props: { message: string; onClose?: () => void }) {
  return (
    <div
      className="card"
      style={{ borderColor: 'var(--red)', background: 'var(--red-dim)', marginBottom: 16 }}
    >
      <div className="flex-between">
        <span style={{ color: 'var(--red)' }}>{props.message}</span>
        {props.onClose && (
          <button className="btn ghost small" onClick={props.onClose}>
            ×
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Farbiger Hinweiskasten für Erfolgs- und Warnmeldungen (z. B. nach
 * Export/Import). Nicht für Fehler gedacht — dafür gibt es ErrorBox.
 */
export function Notice(props: {
  kind: 'success' | 'warning' | 'info';
  onClose?: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className={`notice-box ${props.kind} mb-16`} role="status">
      {props.onClose && (
        <button type="button" className="notice-close" onClick={props.onClose} aria-label="×">
          ×
        </button>
      )}
      {props.children}
    </div>
  );
}

/**
 * Auswahl der Browser-Sichtbarkeit für einen einzelnen Lauf.
 * 'default' folgt der globalen Einstellung, sonst explizit sichtbar/unsichtbar.
 */
export type BrowserVisibility = 'default' | 'visible' | 'hidden';

export function browserVisibilityToOverride(value: BrowserVisibility): boolean | undefined {
  if (value === 'visible') return false;
  if (value === 'hidden') return true;
  return undefined;
}

export function BrowserVisibilitySelect(props: {
  value: BrowserVisibility;
  onChange: (value: BrowserVisibility) => void;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <select
      className="select"
      value={props.value}
      disabled={props.disabled}
      onChange={(e) => props.onChange(e.target.value as BrowserVisibility)}
    >
      <option value="default">{t('browserVisibility.default')}</option>
      <option value="visible">{t('browserVisibility.visible')}</option>
      <option value="hidden">{t('browserVisibility.hidden')}</option>
    </select>
  );
}
