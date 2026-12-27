import type { AnchorHTMLAttributes, MouseEvent } from 'react';

interface PublicLinkProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  destination: string;
  onNavigate: (page: string) => void;
  href: string;
}

/** Keep native link behavior for new tabs, modified clicks and copied URLs. */
export function PublicLink({ destination, onNavigate, href, onClick, ...props }: PublicLinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onNavigate(destination);
  };
  return <a {...props} href={href} onClick={handleClick} />;
}
