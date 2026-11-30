import React, { useEffect, useRef } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { analizarRFC, limpiarRFC } from '../lib/rfc';
import { fijarErrorPropio } from '../lib/formValidation';

// Campo de RFC con validación en vivo: dice exactamente qué parte está mal.
// extraError permite mostrar errores que dependen de otros campos (p. ej. iniciales vs. nombre).
export default function RfcField({ value, onChange, label = 'RFC', className = '', extraError = '' }) {
  const inputRef = useRef(null);
  const a = value ? analizarRFC(value) : null;
  const fisica = a?.rfc.length === 13;
  // Mientras escribe (menos de 12) no se marca como error, solo se guía
  const escribiendo = a && a.rfc.length < 12 && !/[^A-ZÑ&0-9]/.test(a.rfc);

  useEffect(() => {
    fijarErrorPropio(inputRef.current, extraError || '');
  }, [extraError, value]);

  return (
    <div className={`field ${className}`}>
      <label className="field-label" htmlFor="rfc-input">{label}</label>
      <input
        ref={inputRef}
        id="rfc-input"
        className={`input mono ${(a && !a.valido && !escribiendo) || extraError ? 'invalid' : ''}`}
        value={value}
        maxLength={15}
        autoComplete="cajacfdi-sin-autocompletar"
        spellCheck={false}
        onChange={(e) => onChange(limpiarRFC(e.target.value))}
        aria-describedby="rfc-help"
        aria-invalid={Boolean(extraError) || Boolean(a && !a.valido && !escribiendo)}
        required
      />

      <div id="rfc-help" className="rfc-help" aria-live="polite">
        {!a && (
          <span className="field-hint">
            <Info size={13} /> 13 caracteres si es persona física, 12 si es moral. Para público en general usa XAXX010101000.
          </span>
        )}

        {a && (
          <div className="rfc-parts" aria-hidden="true">
            {(fisica || escribiendo
              ? [['Iniciales', 0, 4], ['Fecha AAMMDD', 4, 10], ['Homoclave', 10, 13]]
              : [['Iniciales', 0, 3], ['Fecha AAMMDD', 3, 9], ['Homoclave', 9, 12]]
            ).map(([nombre, ini, fin]) => (
              <span key={nombre} className="rfc-part">
                <code>{a.rfc.slice(ini, fin).padEnd(fin - ini, '·')}</code>
                <small>{nombre}</small>
              </span>
            ))}
          </div>
        )}

        {a && escribiendo && (
          <span className="field-hint">
            <Info size={13} /> {a.rfc.length} de 12–13 caracteres
          </span>
        )}

        {a && !escribiendo && !a.valido &&
          a.errores.map((e) => (
            <span key={e} className="field-hint bad">
              <XCircle size={13} style={{ flexShrink: 0 }} /> {e}
            </span>
          ))}

        {a?.valido && (
          <span className="field-hint ok">
            <CheckCircle2 size={13} /> Formato válido: {(a.nota || a.tipo).replace('RFC genérico: ', '')}
          </span>
        )}

        {extraError && (
          <span className="field-hint bad">
            <XCircle size={13} style={{ flexShrink: 0 }} /> {extraError}
          </span>
        )}

        {a?.valido &&
          a.advertencias.map((w) => (
            <span key={w} className="field-hint warn">
              <AlertTriangle size={13} style={{ flexShrink: 0 }} /> {w}
            </span>
          ))}
      </div>
    </div>
  );
}
