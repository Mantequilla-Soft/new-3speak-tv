import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { openSettings, settingsPath, settingsTab } from '../../lib/settingsLinks';

/**
 * A link to one Settings tab (lib/settingsLinks.js). A plain click opens the
 * dialog over the current page; a middle click, a copied link or a page
 * without the top bar uses the /settings/<tab> address.
 */
export default function SettingsLink({ tab, children, onClick, ...rest }) {
  const navigate = useNavigate();
  const href = settingsPath(tab);
  const click = (e) => {
    onClick?.(e);
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (!openSettings(tab)) navigate(href);
  };
  return <a href={href} {...rest} onClick={click}>{children}</a>;
}

/**
 * /settings and /settings/:tab. Settings is a dialog, not a page: a typed or
 * bookmarked address goes Home and the top bar opens the dialog there, on the
 * tab (issue #579). An unknown tab opens General.
 */
export function SettingsRoute() {
  const { tab } = useParams();
  return <Navigate to="/" replace state={{ openSettings: settingsTab(tab) || true }} />;
}
