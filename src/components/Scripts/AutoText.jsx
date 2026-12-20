import { forwardRef, useCallback, useLayoutEffect, useRef } from 'react';

/** A textarea that grows with its text (no inner scroll bar), from `minRows` up. */
const AutoText = forwardRef(function AutoText({ value, minRows = 2, className = '', onChange, ...rest }, outer) {
  const inner = useRef(null);
  const setRef = useCallback((el) => {
    inner.current = el;
    if (typeof outer === 'function') outer(el);
    else if (outer) outer.current = el;
  }, [outer]);
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value]);
  return (
    <textarea
      ref={setRef}
      rows={minRows}
      value={value ?? ''}
      onChange={onChange}
      className={`scripts-text ${className}`}
      {...rest}
    />
  );
});

export default AutoText;
