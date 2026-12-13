import type { ReactNode } from 'react';
import { navigate, parseLocation, useLocation } from './lib/router';
import HomePage from './pages/HomePage';
import StadiumPage from './pages/StadiumPage';
import OrderPage from './pages/OrderPage';
import AdminPage from './pages/AdminPage';

export default function App() {
  const location = useLocation();
  const { segments, params } = parseLocation(location);
  const eventId = params.get('event');

  let page: ReactNode;
  if (segments.length === 0) {
    page = <HomePage />;
  } else if (segments[0] === 'stadium' && segments[1]) {
    page = (
      <StadiumPage
        key={`${segments[1]}:${eventId ?? ''}`}
        stadiumId={segments[1]}
        eventId={eventId}
      />
    );
  } else if ((segments[0] === 'order' || segments[0] === 'orders') && segments[1]) {
    page = <OrderPage orderId={segments[1]} />;
  } else if (segments[0] === 'admin') {
    page = <AdminPage />;
  } else {
    page = (
      <main className="page">
        <div className="empty-state">
          <h1>Page not found</h1>
          <p className="muted">That link does not point anywhere.</p>
          <button type="button" className="primary-button" onClick={() => navigate('/')}>
            Back to stadiums
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="app">
      <header className="site-header">
        <button type="button" className="brand" onClick={() => navigate('/')}>
          <span className="brand-mark" aria-hidden="true" />
          ForToken
        </button>
        <nav className="site-nav" aria-label="Main navigation">
          <button
            type="button"
            className={`nav-link${segments.length === 0 ? ' is-active' : ''}`}
            onClick={() => navigate('/')}
          >
            Explore
          </button>
          <button
            type="button"
            className={`nav-link${segments[0] === 'admin' ? ' is-active' : ''}`}
            onClick={() => navigate('/admin')}
          >
            Admin
          </button>
        </nav>
      </header>

      {page}

      <footer className="site-footer">
        <p>ForToken · stadium ticketing with a view from every seat.</p>
        <p className="muted small">Demo checkout — no payments are processed.</p>
      </footer>
    </div>
  );
}
