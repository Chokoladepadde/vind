import { render } from 'preact';
import '@fontsource-variable/inter';
import './ui/styles.css';
import { openStore } from './data/store';
import { App } from './ui/app';

render(<App store={openStore()} />, document.getElementById('app')!);
if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
