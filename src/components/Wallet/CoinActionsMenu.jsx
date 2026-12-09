import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Dialog, IconButton, Menu, MenuRow } from '../v2/ui';

const PHONE_QUERY = '(max-width: 767px)';

function usePhone() {
  const [phone, setPhone] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(PHONE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia?.(PHONE_QUERY);
    if (!mq) return undefined;
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/**
 * A coin's own actions on the Wallet page (HIVE: Send, Power up, Savings; HP:
 * Power down, Delegate, Curation; HBD: Send, Savings, Convert; the savings
 * card: Withdraw). A small "more" button on the coin; on a phone the whole row
 * opens it too. A popover beside the button on a wide screen, a bottom sheet
 * on a phone.
 *
 * actions: [{ id, icon, label, onClick } | { id, icon, label, to }].
 * open / onOpenChange: controlled, so the page can open it from a row tap.
 */
export default function CoinActionsMenu({ coin, actions, open, onOpenChange }) {
  const { t } = useTranslation();
  const phone = usePhone();
  const wrapRef = useRef(null);
  const close = () => onOpenChange(false);

  // Popover: a click outside or Esc closes it. The sheet brings its own.
  useEffect(() => {
    if (!open || phone) return undefined;
    const onDown = (e) => { if (!wrapRef.current?.contains(e.target)) onOpenChange(false); };
    const onKey = (e) => { if (e.key === 'Escape') onOpenChange(false); };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, phone, onOpenChange]);

  if (!actions.length) return null;

  const rows = actions.map((a) => (a.to
    ? <MenuRow key={a.id} as={Link} to={a.to} icon={a.icon} onClick={close}>{a.label}</MenuRow>
    : <MenuRow key={a.id} icon={a.icon} onClick={() => { close(); a.onClick(); }}>{a.label}</MenuRow>));
  const label = t('wallet.coinMenu', { coin });

  return (
    <div className="wallet-v2__coin-menu" ref={wrapRef} onClick={(e) => e.stopPropagation()}>
      <IconButton
        icon="more_vert"
        size={32}
        variant="ghost"
        label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
        className="wallet-v2__coin-more"
      />
      {open && !phone && <Menu className="wallet-v2__coin-pop" aria-label={label}>{rows}</Menu>}
      {phone && (
        <Dialog open={open} onClose={close} title={coin} closeLabel={t('common.actions.close')} className="wallet-v2__coin-sheet">
          <div className="wallet-v2__coin-rows" role="menu" aria-label={label}>{rows}</div>
        </Dialog>
      )}
    </div>
  );
}
