import { useCallback, useEffect, useState } from 'preact/hooks';
import type { Setup } from '../core/profile';
import { today } from '../core/time';
import { type Data, type Store, UserError } from '../data/store';
import { Logo } from './logo';
import { Main } from './main';
import { Field, Hero, TopBar } from './parts';
import { Onboarding } from './setup';

type View = { at: 'loading' } | { at: 'login' } | { at: 'error'; text: string } | { at: 'setup' } | { at: 'main'; setup: Setup; data: Data; offline: boolean };
const words = (e: unknown) => (e instanceof UserError ? e.message : 'Something went wrong. Try again.');

export function App({ store }: { store: Store | null }) {
  const [view, setView] = useState<View>({ at: 'loading' }), now = useToday();
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setView({ at: 'loading' });
    try {
      if (!(await store!.signedIn())) return setView({ at: 'login' });
      const { setup, data, offline } = await store!.load();
      setView(setup ? { at: 'main', setup, data, offline } : { at: 'setup' });
    } catch (e) { if (!quiet) setView({ at: 'error', text: words(e) }); }
  }, [store]);
  useEffect(() => { if (store) { store.onSignedOut(() => setView({ at: 'login' })); load(); } }, [store, load]);
  // Pick up the server's version as soon as the phone is online again
  const offline = view.at === 'main' && view.offline;
  useEffect(() => { if (!offline) return; const f = () => load(true); addEventListener('online', f); return () => removeEventListener('online', f); }, [offline, load]);

  if (!store) return <Message title="Vind is not connected yet" text="The app was built without its server address. Follow the steps in README.md." />;
  const signOut = async () => { await store.signOut(); setView({ at: 'login' }); };
  const save = async (setup: Setup) => { try { await store.save(setup); setView((v) => ({ at: 'main', setup, data: v.at === 'main' ? v.data : { runs: [], reports: [], weeks: [] }, offline: false })); return null; } catch (e) { return words(e); } };
  switch (view.at) {
    case 'loading': return <main><Hero bar={<TopBar title="Vind" />}><p class="dim" role="status">Loading</p><div class="skel" style={{ height: '66px' }} /></Hero><div class="body"><div class="card"><div class="skel" /><div class="skel" /><div class="skel" /></div></div></main>;
    case 'login': return <Login onSignIn={async (e, p) => { try { await store.signIn(e, p); } catch (x) { return words(x); } await load(); return null; }} />;
    case 'error': return <Message title="No contact with the server" text={view.text} action={['Try again', () => load()]} />;
    case 'setup': return <Onboarding now={now} onSave={save} onSignOut={signOut} />;
    case 'main': return <Main store={store} setup={view.setup} data={view.data} offline={view.offline} now={now} onData={(data) => setView((v) => (v.at === 'main' ? { ...v, data } : v))} onSave={save} onSignOut={signOut} />;
  }
}
/** Today's date, also when the app has been open or asleep past midnight. */
const clock = () => (import.meta.env.DEV && localStorage.getItem('vind.dev.today')) || today(); // the date can be moved while developing
function useToday() {
  const [d, set] = useState(clock);
  useEffect(() => { const f = () => set(clock()), t = setInterval(f, 60_000); document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f); }; }, []);
  return d;
}
const Message = ({ title, text, action }: { title: string; text: string; action?: [string, () => void] }) => (
  <main class="plain"><Hero bar={<TopBar title="Vind" />} /><div class="body"><section class="card"><h2 class="big">{title}</h2><p style={{ marginTop: '8px' }}>{text}</p>{action && <div class="btns"><button class="btn" onClick={action[1]}>{action[0]}</button></div>}</section></div></main>
);
function Login({ onSignIn }: { onSignIn: (email: string, password: string) => Promise<string | null> }) {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: Event) {
    e.preventDefault();
    if (busy) return;
    if (!email.trim() || !pw) return setErr('Write your email and password.');
    setBusy(true); setErr('');
    const x = await onSignIn(email.trim(), pw);
    if (x) { setErr(x); setBusy(false); }
  }
  return (
    <main class="plain">
      <Hero wind={4}><Logo class="mark xl" /><h1 style={{ textAlign: 'center', fontSize: '1.875rem' }}>Vind</h1><p class="dim" style={{ textAlign: 'center', margin: '4px 0 20px' }}>Your running coach</p></Hero>
      <div class="body"><form class="card" style={{ paddingTop: 0, paddingBottom: '20px' }} noValidate onSubmit={submit}>
        <Field label="Email" type="email" autoComplete="username" value={email} onValue={setEmail} />
        <Field label="Password" type="password" autoComplete="current-password" value={pw} onValue={setPw} />
        <p class="err" role="alert">{err}</p>
        <div class="btns"><button class="btn" aria-disabled={busy}>{busy ? 'Signing in' : 'Sign in'}</button></div>
      </form></div>
    </main>
  );
}
