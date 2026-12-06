import { ChevronRight, Home } from 'lucide-react';
import { Link, useLocation } from 'react-router';

const SEGMENT_LABELS: Record<string, string> = {
  profile: 'Profile',
  cars: 'Cars',
  calendar: 'Fleet Calendar',
  catalog: 'Manufacturers, Brands & Models',
  new: 'New',
  branches: 'Branches',
  dropoffs: 'Drop-off Locations',
  clients: 'Clients',
  documents: 'Documents',
  queue: 'Verification Queue',
  reservations: 'Reservations',
  conditions: 'Condition Reports',
  payments: 'Payments & Refunds',
  invoices: 'Invoices & Credit Notes',
  damages: 'Damage Reports',
  fines: 'Traffic Fines',
  maintenance: 'Maintenance',
  pricing: 'Pricing',
  categories: 'Category Pricing',
  promos: 'Promo Codes',
  extras: 'Extras & Loyalty',
  'audit-logs': 'Audit Logs',
  admin: 'Administration',
  settings: 'Settings',
  'tax-rules': 'Tax Rules',
  currencies: 'Currencies',
  users: 'Users & Roles',
  countries: 'Countries',
  cities: 'Cities',
};

export function Breadcrumbs() {
  const { pathname } = useLocation();
  const segments = pathname.split('/').filter(Boolean);

  if (segments.length === 0) return null;

  return (
    <nav aria-label="Breadcrumb" className="mb-4 flex items-center gap-1.5 text-xs text-slate-500">
      <Link to="/" className="inline-flex items-center gap-1 hover:text-slate-800">
        <Home className="h-3.5 w-3.5" />
        Dashboard
      </Link>
      {segments.map((seg, idx) => {
        const href = '/' + segments.slice(0, idx + 1).join('/');
        const isLast = idx === segments.length - 1;
        const label = /^\d+$/.test(seg) ? `#${seg}` : SEGMENT_LABELS[seg] ?? seg;
        const isNonLinkParent = seg === 'admin' || seg === 'pricing' || seg === 'documents';
        return (
          <span key={href} className="inline-flex items-center gap-1.5">
            <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            {isLast || isNonLinkParent ? (
              <span className={isLast ? 'font-medium text-slate-800' : 'text-slate-500'}>{label}</span>
            ) : (
              <Link to={href} className="hover:text-slate-800">
                {label}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
