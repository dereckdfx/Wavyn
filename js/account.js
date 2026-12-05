import { connectCloudLibrary } from './cloud-library.js';
import { syncLastPlayed } from './cloud-playback.js';
import { cloudCollections } from './store.js';

export async function initAccount(refresh, restoreLastTrack) {
  const response = await fetch('/data/supabase.json');
  if (!response.ok) return;
  const config = await response.json();
  if (!config.url || !config.publishableKey) return;

  const dialog = document.querySelector('#cloud-account');
  const status = document.querySelector('#account-sync');
  const message = dialog.querySelector('#account-message');
  const sessionPanel = dialog.querySelector('[data-account-session]');
  const loginPanel = dialog.querySelector('[data-account-login]');
  const { client, sync } = await connectCloudLibrary(config, refresh, (text) => { status.textContent = text; });
  syncLastPlayed(client, restoreLastTrack);
  const callback = new URL('/library', location.origin).href;

  document.querySelector('#account-open').hidden = false;
  const libraryButton = document.querySelector('[data-do=cloud-account]');
  if (libraryButton) libraryButton.hidden = false;
  document.querySelector('#account-open').addEventListener('click', () => dialog.showModal());
  dialog.querySelector('[data-account-close]').addEventListener('click', () => dialog.close());

  client.auth.onAuthStateChange((_, session) => {
    const user = session?.user;
    sessionPanel.hidden = !user;
    loginPanel.hidden = !!user;
    dialog.querySelector('[data-account-user]').textContent = user?.email || user?.phone || 'Sesión activa';
    dialog.querySelector('[data-account-import]').hidden = !user || !Object.values(cloudCollections).some((set) => set.guestItems().length);
  });

  async function run(button, operation, success) {
    button.disabled = true;
    message.textContent = '';
    try {
      const { error } = await operation();
      message.textContent = error ? error.message : success;
    } catch {
      message.textContent = 'No se pudo conectar. Intenta nuevamente.';
    } finally {
      button.disabled = false;
    }
  }

  for (const button of dialog.querySelectorAll('[data-provider]')) {
    const { provider } = button.dataset;
    button.hidden = !config.providers.includes(provider);
    button.addEventListener('click', () => run(button, () => client.auth.signInWithOAuth({
      provider, options: { redirectTo: callback },
    }), ''));
  }

  const email = dialog.querySelector('[data-account-email]');
  email.addEventListener('submit', (event) => {
    event.preventDefault();
    run(event.submitter, () => client.auth.signInWithOtp({
      email: new FormData(email).get('email').trim(), options: { emailRedirectTo: callback },
    }), 'Revisa tu correo para abrir el enlace de acceso.');
  });

  const phone = dialog.querySelector('[data-account-phone]');
  const verify = dialog.querySelector('[data-account-verify]');
  let pendingPhone = '';
  phone.hidden = !config.providers.includes('phone');
  phone.addEventListener('submit', (event) => {
    event.preventDefault();
    const number = new FormData(phone).get('phone').trim();
    run(event.submitter, async () => {
      const result = await client.auth.signInWithOtp({ phone: number });
      if (!result.error) { pendingPhone = number; verify.hidden = false; }
      return result;
    }, 'Enviamos un código por SMS.');
  });
  verify.addEventListener('submit', (event) => {
    event.preventDefault();
    run(event.submitter, () => client.auth.verifyOtp({
      phone: pendingPhone, token: new FormData(verify).get('code').trim(), type: 'sms',
    }), 'Sesión iniciada.');
  });

  dialog.querySelector('[data-account-signout]').addEventListener('click', (event) => {
    run(event.currentTarget, () => client.auth.signOut({ scope: 'local' }), 'Sesión cerrada.');
  });
  dialog.querySelector('[data-account-import]').addEventListener('click', (event) => {
    const button = event.currentTarget;
    for (const set of Object.values(cloudCollections)) {
      for (const id of set.guestItems()) if (!set.has(id)) set.add(id);
    }
    button.hidden = true;
    refresh();
    void sync();
  });
}
