import { useEffect, useRef, useState } from 'react';
import { supabase } from '../data/supabaseClient';
import styles from './AdminDashboard.module.css';

export default function ResetAccessDialog({ userId, name, collectionId, onClose }: {
  userId: string; name: string; collectionId: string; onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [temporary, setTemporary] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => { dialog.current?.showModal(); }, []);

  async function reset() {
    if (busy || temporary) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.functions.invoke('family-password', {
        body: { action: 'reset', userId, collectionId },
      });
      if (error || typeof data?.temporaryPassword !== 'string') {
        setMessage('No pudimos confirmar el restablecimiento. Comprueba la conexión y los permisos antes de intentarlo otra vez.');
        return;
      }
      setTemporary(data.temporaryPassword);
    } catch {
      setMessage('No pudimos confirmar el restablecimiento.');
    } finally {
      setBusy(false);
    }
  }

  return <dialog ref={dialog} className={styles.resetDialog} aria-labelledby="reset-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
    <h2 id="reset-title">Restablecer acceso de {name}</h2>
    {temporary ? <>
      <p>Comparte esta contraseña por privado con {name}. Se muestra solo aquí y se reemplaza cuando la persona elige una nueva.</p>
      <label>Contraseña temporal
        <input type="text" readOnly value={temporary} autoComplete="off" spellCheck={false} onFocus={event => event.target.select()} />
      </label>
      <button type="button" onClick={async () => {
        try {
          await navigator.clipboard.writeText(temporary);
          setMessage('Contraseña temporal copiada.');
        } catch {
          setMessage('Selecciona y copia la contraseña manualmente.');
        }
      }}>Copiar contraseña</button>
    </> : <p>Confirma primero que la solicitud viene de {name}. La contraseña anterior dejará de funcionar al generar la temporal.</p>}
    {message && <p role="status">{message}</p>}
    <div className={styles.resetActions}>
      <button type="button" disabled={busy} onClick={onClose}>{temporary ? 'Cerrar' : 'Cancelar'}</button>
      {!temporary && <button type="button" disabled={busy} onClick={() => void reset()}>
        {busy ? 'Generando…' : 'Generar contraseña temporal'}
      </button>}
    </div>
  </dialog>;
}
