import { SettingRow, Toggle, Icon } from '../v2/ui';
import { cx } from '../v2/helpers';
import './SettingsModal.scss';

// The card pieces of Settings, shared with the places Settings cards moved to
// (Edit profile's Links & payouts, the Earn page).

// One card of settings (38a-c): a 4px bar in the section's tone and its title,
// then the rows. On/off rows are SettingRow + Toggle, divided by 1px lines
// (STYLE_GUIDE §11). `aside` sits at the right of the title.
export function Section({ title, tone = 'accent', aside, children, className, id, heading: Heading = 'h3' }) {
  return (
    <section className={cx('settings-section', className)} id={id}>
      {(title || aside) && (
        <div className="settings-section-head">
          {title && <Heading className={cx('settings-section-title', tone === 'cyan' && 'is-cyan')}>{title}</Heading>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

// A switch row: the title doubles as the switch's accessible name (or `label`).
// `variant`: rows divided by 1px lines (default, 38b), each row in its own well
// ('well', the ads card in 38a), or title-only rows without lines ('plain', the
// notification kinds in 38b). `tone="cyan"` for the feed and notification
// switches the boards draw in cyan.
export function Row({ title, desc, checked, onChange, disabled, icon, tone, variant, label }) {
  return (
    <SettingRow
      title={title}
      sub={desc}
      icon={icon}
      className={cx('settings-row', variant && `is-${variant}`)}
      control={<Toggle checked={!!checked} onChange={onChange} label={label || title} disabled={disabled} tone={tone} />}
    />
  );
}

// Loading / saving, or why a save failed (an accent wash with the reason, 38c).
export function Status({ error, children }) {
  if (error) {
    return (
      <div className="settings-error" role="alert">
        <Icon name="error" size={18} className="settings-error-icon" />
        <span>{error}</span>
      </div>
    );
  }
  if (!children) return null;
  return <p className="settings-status">{children}</p>;
}
