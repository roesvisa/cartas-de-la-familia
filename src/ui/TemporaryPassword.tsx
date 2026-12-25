import { useState } from 'react';
import { supabase } from '../data/supabaseClient';
import { Button, Title } from './Components';
import styles from './App.module.css';

export default function TemporaryPassword({ onSignOut }: { onSignOut: () => Promise<void> }) {
  const [temporaryPassword, setTemporary] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);
  const [error, setError] = useState('');

  async function finish() {
    try {
      await onSignOut();
    } catch {
      setError('La contraseña cambió. Cierra esta pestaña y abre el inicio de sesión con tu nueva contraseña.');
    }
  }

  return <div className={styles.app}><main className={styles.main}><section className={styles.login}>
    <Title>Cambiar contraseña temporal</Title>
    <p>Elige una contraseña de al menos 8 caracteres para volver a tu colección.</p>
    {changed ? <>
      <p role="status">Contraseña guardada. Inicia sesión con tu nueva contraseña.</p>
      <Button onClick={() => void finish()}>Ir al inicio de sesión</Button>
    </> : <form className={styles.loginForm} onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setError('');
      if (password !== confirmation) {
        setError('Las contraseñas nuevas deben coincidir.');
        return;
      }
      if (new TextEncoder().encode(password).length > 72 || password === temporaryPassword) {
        setError('Usa una contraseña distinta de la temporal y de hasta 72 bytes.');
        return;
      }
      setBusy(true);
      try {
        const { data, error: requestError } = await supabase.functions.invoke('family-password', {
          body: { action: 'complete', temporaryPassword, password },
        });
        if (requestError || data?.changed !== true) {
          setError('No pudimos guardar la contraseña. Revisa la clave temporal y prueba otra contraseña nueva.');
          return;
        }
        setTemporary('');
        setPassword('');
        setConfirmation('');
        setChanged(true);
      } catch {
        setError('No pudimos completar la solicitud. Inténtalo de nuevo.');
      } finally {
        setBusy(false);
      }
    }}>
      <label htmlFor="temporary-key">Contraseña temporal</label>
      <div className={styles.field}><input id="temporary-key" type="password" autoComplete="current-password" required value={temporaryPassword} onChange={event => setTemporary(event.target.value)} /></div>
      <label htmlFor="permanent-key">Nueva contraseña</label>
      <div className={styles.field}><input id="permanent-key" type="password" autoComplete="new-password" minLength={8} required value={password} onChange={event => setPassword(event.target.value)} /></div>
      <label htmlFor="confirm-key">Confirma la nueva contraseña</label>
      <div className={styles.field}><input id="confirm-key" type="password" autoComplete="new-password" minLength={8} required value={confirmation} onChange={event => setConfirmation(event.target.value)} /></div>
      <Button disabled={busy}>{busy ? 'Guardando…' : 'Guardar contraseña'}</Button>
    </form>}
    {error && <p role="alert">{error}</p>}
    {!changed && <Button type="button" onClick={() => void onSignOut().catch(() => setError('No pudimos cerrar la sesión.'))}>Cerrar sesión</Button>}
  </section></main></div>;
}
