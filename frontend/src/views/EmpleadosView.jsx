import React, { useState } from 'react';
import { KeyRound, Pencil, Plus, Power, ShieldCheck, UserCog } from 'lucide-react';
import { apiRequest } from '../api';
import { initials, toneFromId } from '../lib/format';
import { Badge, EmptyState, Field, FormModal, NameInput, PageHeader, Spinner, StatusBadge } from '../components/ui';

const EMPTY = { nombre: '', usuario: '', password: '', rol: 'CAJERO', estatus: 'ACTIVO' };

export default function EmpleadosView({ empleados, user, notify, reload }) {
  const [form, setForm] = useState(null);
  const [editId, setEditId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(null);

  function openEdit(emp) {
    setEditId(emp.id_empleado);
    setForm({ nombre: emp.nombre, usuario: emp.usuario, password: '', rol: emp.rol, estatus: emp.estatus });
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    try {
      if (editId) {
        await apiRequest(`/empleados/${editId}`, { method: 'PUT', body: JSON.stringify(form) });
        notify('success', `Empleado ${form.usuario.trim().toLowerCase()} actualizado.`);
      } else {
        await apiRequest('/empleados', { method: 'POST', body: JSON.stringify(form) });
        notify('success', `Empleado ${form.usuario.trim().toLowerCase()} registrado.`);
      }
      setForm(null);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggle(emp) {
    setBusy(emp.id_empleado);
    try {
      const estatus = emp.estatus === 'ACTIVO' ? 'INACTIVO' : 'ACTIVO';
      await apiRequest(`/empleados/${emp.id_empleado}`, {
        method: 'PUT',
        body: JSON.stringify({ nombre: emp.nombre, usuario: emp.usuario, rol: emp.rol, estatus })
      });
      notify('success', estatus === 'ACTIVO' ? `${emp.nombre} puede volver a iniciar sesión.` : `${emp.nombre} ya no podrá iniciar sesión.`);
      await reload();
    } catch (err) {
      notify('error', err.message);
    } finally {
      setBusy(null);
    }
  }

  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const isSelf = editId === user.id_empleado;

  return (
    <>
      <PageHeader
        title="Empleados"
        subtitle="Usuarios con acceso a la caja. Solo los administradores ven este módulo."
        actions={
          <button className="btn btn-primary" onClick={() => { setEditId(null); setForm(EMPTY); }}>
            <Plus size={17} /> Nuevo empleado
          </button>
        }
      />

      <div className="card">
        {empleados.length === 0 ? (
          <EmptyState icon={UserCog} title="Sin empleados" />
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Empleado</th>
                  <th>Usuario</th>
                  <th>Rol</th>
                  <th>Estatus</th>
                  <th className="right"><span className="sr-only">Acciones</span></th>
                </tr>
              </thead>
              <tbody>
                {empleados.map((emp) => {
                  const self = emp.id_empleado === user.id_empleado;
                  return (
                    <tr key={emp.id_empleado}>
                      <td>
                        <div style={{ display: 'flex', gap: '0.7rem', alignItems: 'center' }}>
                          <span className={`avatar ${toneFromId(emp.id_empleado)}`}>{initials(emp.nombre)}</span>
                          <div>
                            <div className="cell-main">{emp.nombre} {self && <Badge tone="info">Tú</Badge>}</div>
                            <div className="cell-sub">ID #{emp.id_empleado}</div>
                          </div>
                        </div>
                      </td>
                      <td><span className="mono">{emp.usuario}</span></td>
                      <td>
                        {emp.rol === 'ADMIN' ? (
                          <Badge tone="accent"><ShieldCheck size={12} /> Administrador</Badge>
                        ) : (
                          <Badge tone="neutral">Cajero</Badge>
                        )}
                      </td>
                      <td><StatusBadge estatus={emp.estatus} /></td>
                      <td>
                        <div className="row-actions">
                          <button className="icon-btn" onClick={() => openEdit(emp)} title="Editar" aria-label={`Editar ${emp.nombre}`}>
                            <Pencil size={15} />
                          </button>
                          {!self && (
                            <button
                              className={`btn btn-sm ${emp.estatus === 'ACTIVO' ? 'btn-danger-soft' : 'btn-success-soft'}`}
                              onClick={() => toggle(emp)}
                              disabled={busy === emp.id_empleado}
                            >
                              {busy === emp.id_empleado ? <Spinner size={13} /> : <Power size={13} />}
                              {emp.estatus === 'ACTIVO' ? 'Desactivar' : 'Activar'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <FormModal
        open={!!form}
        title={editId ? 'Editar empleado' : 'Nuevo empleado'}
        subtitle={editId ? 'Deja la contraseña vacía para conservar la actual.' : 'El empleado usará este usuario y contraseña para entrar.'}
        onClose={() => setForm(null)}
        onSubmit={save}
        submitting={saving}
        submitLabel={editId ? 'Guardar cambios' : 'Registrar empleado'}
      >
        {form && (
          <>
            <Field label="Nombre completo" className="span-2" hint="Sin números ni caracteres especiales.">
              <NameInput campo="El nombre del empleado" maxLength={150} value={form.nombre} onChange={set('nombre')} required />
            </Field>
            <Field
              label="Usuario"
              hint={
                form.usuario && form.usuario !== form.usuario.toLowerCase()
                  ? `Se guardará como: ${form.usuario.trim().toLowerCase()} (el usuario no distingue mayúsculas)`
                  : '3 a 50 caracteres: letras, números, punto, guion o guion bajo. No distingue mayúsculas.'
              }
              hintTone={form.usuario && form.usuario !== form.usuario.toLowerCase() ? 'warn' : ''}
            >
              <input
                className="input mono"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                minLength={3}
                maxLength={50}
                pattern="[A-Za-z0-9._\-]{3,50}"
                data-msg="El usuario solo puede tener letras sin acento, números, punto, guion o guion bajo, sin espacios."
                value={form.usuario}
                onChange={set('usuario')}
                required
              />
            </Field>
            <Field label={editId ? 'Nueva contraseña' : 'Contraseña'} hint="Mínimo 6 caracteres">
              <div className="input-icon">
                <KeyRound size={16} />
                <input
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  minLength={6}
                  value={form.password}
                  onChange={set('password')}
                  required={!editId}
                  placeholder={editId ? '••••••' : ''}
                />
              </div>
            </Field>
            <Field label="Rol" hint={isSelf ? 'No puedes cambiar tu propio rol' : null}>
              <select className="input" value={form.rol} onChange={set('rol')} disabled={isSelf}>
                <option value="CAJERO">Cajero: vende y consulta</option>
                <option value="ADMIN">Administrador: acceso completo</option>
              </select>
            </Field>
            <Field label="Estatus" hint={isSelf ? 'No puedes desactivar tu cuenta' : null}>
              <select className="input" value={form.estatus} onChange={set('estatus')} disabled={isSelf}>
                <option value="ACTIVO">Activo</option>
                <option value="INACTIVO">Inactivo</option>
              </select>
            </Field>
          </>
        )}
      </FormModal>
    </>
  );
}
