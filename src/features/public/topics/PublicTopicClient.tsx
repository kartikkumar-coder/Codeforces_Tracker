import { useEffect } from 'react';
import { parseTopicRoute, topicMetadata } from '@/features/public/topics/publicTopics';
import { PublicTopicSite } from '@/features/public/topics/PublicTopicSite';

/** Development and SPA fallback for paths without a generated static page. */
export default function PublicTopicClient({ pathname }: { pathname: string }) {
  useEffect(() => {
    const route = parseTopicRoute(pathname);
    if (!route) return;
    const metadata = topicMetadata(route);
    document.title = metadata.title;
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    if (description) description.content = metadata.description;
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    if (metadata.path) {
      canonical.href = window.location.origin + metadata.path;
      document.head.appendChild(canonical);
    } else {
      const robots = document.createElement('meta');
      robots.name = 'robots';
      robots.content = 'noindex';
      document.head.appendChild(robots);
      return () => robots.remove();
    }
    return () => canonical.remove();
  }, [pathname]);
  return <><link rel="stylesheet" href="/topic-pages.css" /><PublicTopicSite pathname={pathname} /></>;
}
