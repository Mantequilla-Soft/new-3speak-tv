import { forwardRef, useMemo } from 'react';

// React 19 re-applies `dangerouslySetInnerHTML` whenever the `{ __html }` OBJECT
// is a new one (React 18 compared the strings), so an inline object rewrites the
// HTML on every render: selections are lost and every embedded player (iframe)
// in it reloads, e.g. a video in a Shorts comment while the viewer types a reply.
// These keep the object while the string stays the same.

/** A stable `{ __html }` for `dangerouslySetInnerHTML`, new only when `html` changes. */
export function useInnerHtml(html) {
  return useMemo(() => ({ __html: html ?? '' }), [html]);
}

/** An element (`as`, default div) showing this already-sanitised HTML. */
const RawHtml = forwardRef(function RawHtml({ as: Tag = 'div', html, ...rest }, ref) {
  const inner = useInnerHtml(html);
  return <Tag ref={ref} {...rest} dangerouslySetInnerHTML={inner} />;
});

export default RawHtml;
