import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './app/store';
import App from './App.tsx';
import './index.css';

if (import.meta.env.DEV) {
  import('@locator/runtime')
    .then(({ setup }) => {
      setup();
    })
    .catch(() => {
      // Ignore if dev-only LocatorJS runtime fails to load
    });
}

createRoot(document.getElementById('root')!).render(
  <Provider store={store}>
    <App />
  </Provider>
);
