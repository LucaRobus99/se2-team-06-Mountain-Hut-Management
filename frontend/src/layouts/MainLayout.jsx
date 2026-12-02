import { Container } from 'react-bootstrap';
import { Link, Outlet, useLocation } from 'react-router';
import AppNavbar from '../components/AppNavbar.jsx';
import '../styles/edelweiss-pages.css';

const FULL_WIDTH_ROUTES = new Set(['/', '/login', '/register', '/forgot-password', '/reset-password', '/change-password', '/availability', '/menu', '/about', '/find-us', '/book', '/my-bookings', '/my-account']);

export default function MainLayout() {
  const pathname = useLocation().pathname;
  // Booking confirmations have a dynamic :bookingId and must keep their full-bleed photo.
  const fullWidth = FULL_WIDTH_ROUTES.has(pathname) || pathname.startsWith('/book/confirmation/') || pathname === '/my-hikes' || pathname.startsWith('/my-hikes/');
  return (
    <div className="app-shell">
      <AppNavbar />
      <main className={`flex-grow-1 ${fullWidth ? 'eh-home-main' : 'py-4 py-md-5'}`}>
        {fullWidth ? <Outlet /> : <Container><Outlet /></Container>}
      </main>
      <footer className="eh-footer" aria-label="Site footer">
        <div className="eh-wide-wrap">
          <div className="eh-footer-content">
            <div className="eh-footer-group">
              <h2>Find us</h2>
              <p>Streda Mastlè 64 · Santa Cristina<br />Seceda, Val Gardena</p>
              <Link to="/find-us#getting-here" className="eh-footer-directions" onClick={event => {
                if (pathname === '/find-us' && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
                  event.preventDefault();
                  window.scrollTo({ top: 0, left: 0, behavior: 'smooth' });
                }
              }}>Directions ↗</Link>
            </div>
            <div className="eh-footer-group">
              <h2>Opening hours</h2>
              <p>Daily · 09:00–21:00</p>
              <p className="eh-footer-small">Indicative · seasonal access and weather permitting</p>
            </div>
            <div className="eh-footer-group">
              <h2>Contact</h2>
              <a href="tel:+393663649009">+39 366 364 9009</a>
              <a href="mailto:info@edelweisshut.example">info@edelweisshut.example</a>
            </div>
          </div>
          <div className="eh-footer-bottom">
            <span>© {new Date().getFullYear()} Edelweiss Hut</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
