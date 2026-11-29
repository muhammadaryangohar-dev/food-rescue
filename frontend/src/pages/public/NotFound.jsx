import { Link } from 'react-router-dom';
import { useTitle } from '../../hooks/useApi.js';

export default function NotFound({ home = '/' }) {
  useTitle('Page not found');
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-4xl font-extrabold">We couldn't find that page</h1>
      <p className="mt-3 text-ink-soft">The address may be wrong, or the page belongs to a different kind of account.</p>
      <Link to={home} className="btn btn-primary mt-7">Go back home</Link>
    </div>
  );
}
