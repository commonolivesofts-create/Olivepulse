import { Illustration } from './Illustration.jsx';

/**
 * A page-level message (Stage 5G): page not found, no access, the server cannot be reached. The line-and-node
 * illustration with an icon, an optional code in monospace ("404"), a title, an explanation and an action.
 * `fullPage` centres it on the whole screen on the grid texture (outside the app layout).
 * @param {{ icon: import('react').ElementType, code?: string, title: string, children?: import('react').ReactNode,
 *           action?: import('react').ReactNode, fullPage?: boolean, as?: 'main' | 'div' }} props
 *   `as` is the outer element: "main" when the message is the whole page (it then is the page's main landmark).
 */
export function StatusMessage({ icon, code, title, children, action, fullPage = false, as: Outer = 'div' }) {
  return (
    <Outer
      className={`flex flex-col items-center px-4 text-center ${
        fullPage ? 'min-h-screen justify-center bg-grid py-10' : 'py-12'
      }`}
    >
      <Illustration icon={icon} iconSize={24} className="w-60 sm:w-72" />
      {code && <p className="mt-5 font-mono text-small tracking-widest text-ink-muted">{code}</p>}
      <h1 className={`${code ? 'mt-1' : 'mt-5'} text-title font-semibold text-ink`}>{title}</h1>
      {children && <div className="mt-2 max-w-md text-ink-muted">{children}</div>}
      {action && <div className="mt-5 flex flex-wrap justify-center gap-2">{action}</div>}
    </Outer>
  );
}
