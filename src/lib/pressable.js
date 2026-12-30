/**
 * What a <div> or <span> with an onClick needs to work without a mouse: it can
 * be reached with Tab, says it is a button, and Enter or Space press it. Only
 * for elements with no other button or link inside; a real <button> is better
 * wherever the styles allow one.
 */
export const pressKeys = (onPress) => ({
  role: 'button',
  tabIndex: 0,
  onKeyDown: (e) => {
    if (e.target !== e.currentTarget || (e.key !== 'Enter' && e.key !== ' ')) return;
    e.preventDefault();
    onPress(e);
  },
});
export const pressable = (onPress) => ({ ...pressKeys(onPress), onClick: onPress });
