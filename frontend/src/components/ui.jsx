import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, Loader2, Search, X } from 'lucide-react';
import { fijarErrorPropio, onInputLimpiarValidez, onInvalidEspanol } from '../lib/formValidation';
import { errorNombreEstricto, errorNombreProducto } from '../lib/names';

export function PageHeader({ title, subtitle, actions }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {actions && <div className="page-actions">{actions}</div>}
    </header>
  );
}

export function Field({ label, hint, hintTone, children, className = '' }) {
  return (
    <label className={`field ${className}`}>
      <span className="field-label">{label}</span>
      {children}
      {hint && <span className={`field-hint ${hintTone || ''}`}>{hint}</span>}
    </label>
  );
}

// Campo de texto para nombres: avisa al navegador (en español) si hay números,
// caracteres especiales o más de un espacio entre palabras.
// autoComplete con un valor que el navegador no reconoce: así no rellena nombres guardados
export function NameInput({ campo, tipo = 'estricto', onChange, onBlur, autoComplete = 'cajacfdi-sin-autocompletar', ...props }) {
  const revisar = (el) => {
    const mensaje = tipo === 'producto' ? errorNombreProducto(el.value, campo) : errorNombreEstricto(el.value, campo);
    fijarErrorPropio(el, mensaje);
  };

  return (
    <input
      className="input"
      autoComplete={autoComplete}
      {...props}
      onChange={(e) => {
        revisar(e.currentTarget);
        onChange?.(e);
      }}
      onBlur={(e) => {
        revisar(e.currentTarget);
        onBlur?.(e);
      }}
    />
  );
}

export function SearchInput({ value, onChange, placeholder, inputRef, shortcut, onKeyDown, autoFocus }) {
  return (
    <div className="input-icon">
      <Search size={17} />
      <input
        ref={inputRef}
        className="input"
        type="search"
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        autoFocus={autoFocus}
        aria-label={placeholder}
      />
      {shortcut && !value && <kbd>{shortcut}</kbd>}
    </div>
  );
}

export function Badge({ tone = 'neutral', dot, children, className = '' }) {
  return (
    <span className={`badge badge-${tone} ${className}`}>
      {dot && <span className="dot" />}
      {children}
    </span>
  );
}

export function StatusBadge({ estatus }) {
  const activo = estatus === 'ACTIVO';
  return (
    <Badge tone={activo ? 'success' : 'neutral'} dot>
      {activo ? 'Activo' : estatus === 'INACTIVO' ? 'Inactivo' : estatus}
    </Badge>
  );
}

export function Stat({ icon: Icon, label, value, sub, tone = 'tone-1' }) {
  return (
    <div className={`card stat ${tone}`}>
      <div className="stat-icon">
        <Icon size={19} />
      </div>
      <div>
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Icon size={24} />
      </div>
      <h4>{title}</h4>
      {text && <p>{text}</p>}
      {action}
    </div>
  );
}

export function Spinner({ size = 16 }) {
  return <Loader2 size={size} className="spin" />;
}

export function Modal({ open, title, subtitle, onClose, children, footer, size = '' }) {
  const boxRef = useRef(null);
  // onClose suele ser una función nueva en cada render: se guarda en una ref
  // para que el efecto (y el auto-foco) solo corran al abrir el modal.
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onCloseRef.current();
    document.addEventListener('keydown', onKey);
    // Enfocar el primer campo al abrir
    const t = setTimeout(() => {
      const el = boxRef.current?.querySelector('input:not([type=hidden]), select, textarea, button.btn-primary');
      el?.focus();
    }, 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      clearTimeout(t);
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        ref={boxRef}
        className={`modal ${size}`}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
            <X size={18} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  );
}

const TOAST_ICONS = { success: CheckCircle2, error: AlertTriangle, info: Info };

export function Toasts({ toasts, onDismiss }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => {
        const Icon = TOAST_ICONS[t.type] || Info;
        return (
          <div key={t.id} className={`toast ${t.type}`} role={t.type === 'error' ? 'alert' : 'status'}>
            <Icon size={18} />
            <div className="t-body">{t.text}</div>
            <button className="icon-btn" style={{ width: 24, height: 24 }} onClick={() => onDismiss(t.id)} aria-label="Cerrar aviso">
              <X size={14} />
            </button>
          </div>
        );
      })}
    </div>
  );
}

// Formulario dentro de un modal: botón de guardar con estado de carga y avisos del navegador en español
export function FormModal({ open, title, subtitle, onClose, onSubmit, submitting, submitLabel, children, size }) {
  return (
    <Modal open={open} title={title} subtitle={subtitle} onClose={onClose} size={size}>
      <form
        onSubmit={onSubmit}
        onInvalidCapture={onInvalidEspanol}
        onInputCapture={onInputLimpiarValidez}
        onChangeCapture={onInputLimpiarValidez}
        autoComplete="off"
      >
        <div className="form-grid">{children}</div>
        <div className="modal-foot" style={{ margin: '1.25rem -1.25rem -1.25rem' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={submitting}>
            {submitting && <Spinner />}
            {submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}
