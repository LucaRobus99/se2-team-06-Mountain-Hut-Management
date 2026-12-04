import { Link } from 'react-router';
import hero from '../assets/edelweiss-booking-background.png';
import '../styles/account-bookings.css';
import '../styles/hikes.css';

const paths = {
  mountain: 'M2 20 9 5l5 8 3-5 5 12H2Z M6 12l3 2 3-2',
  route: 'M6 3a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM18 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM9 6h7a3 3 0 0 1 0 6H8a3 3 0 0 0 0 6h7',
  clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 7v5l4 2',
  sunrise: 'M3 19h18M5 15h14M8 15a4 4 0 0 1 8 0M12 3v4M3 8l3 3M21 8l-3 3',
  sunset: 'M3 19h18M5 15h14M8 15a4 4 0 0 1 8 0M12 3v5M9 5l3 3 3-3',
  arrow: 'm9 5 7 7-7 7',
  back: 'm14 5-7 7 7 7',
  pin: 'M12 22S4 14 4 9a8 8 0 1 1 16 0c0 5-8 13-8 13ZM12 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  check: 'm5 12 4 4L19 6',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 11v5M12 7v1',
  plus: 'M12 5v14M5 12h14',
  up: 'm5 14 7-7 7 7', down: 'm5 10 7 7 7-7', trash: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
};
export function HikeIcon({ name, className = '' }) {
  return <svg className={`eh-hike-icon ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name] || paths.mountain} /></svg>;
}
export function HikeHero({ title, subtitle, eyebrow = 'YOUR ALPINE JOURNEY' }) {
  return <header className="eh-profile-hero eh-hike-hero" style={{ backgroundImage: `url(${hero})` }}><div className="eh-profile-hero-shade"><div className="eh-wide-wrap eh-profile-hero-inner"><p className="eh-profile-eyebrow">{eyebrow}</p><h1>{title}</h1><p>{subtitle}</p></div></div></header>;
}
export function HikeBack() { return <Link className="eh-hike-back" to="/my-hikes"><HikeIcon name="back" /> Back to My Hikes</Link>; }
export function HikeSection({ title, subtitle, icon, children }) {
  return <section className="eh-hike-panel"><div className="eh-hike-section-head">{icon && <span className="eh-hike-icon-tile"><HikeIcon name={icon} /></span>}<div><h2>{title}</h2><p>{subtitle}</p></div></div>{children}</section>;
}
export function HikeError({ message, retry }) {
  return <div className="eh-hike-error" role="alert"><HikeIcon name="info" /><div>{message}{retry && <button className="eh-hike-retry" type="button" onClick={retry}>Try again</button>}</div></div>;
}
