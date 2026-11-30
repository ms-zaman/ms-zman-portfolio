/**
 * The blog archive: one search field over the whole archive (Fuse.js on title, description and
 * tags), then every matching post as a ruled index. No tag cloud and no paging until the archive
 * is big enough to need them (about 25 posts).
 */
import { useMemo, useState } from 'react';
import Fuse from 'fuse.js';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';

interface Post { slug: string; title: string; description: string; date: string; tags: string[]; readTime: string }

// UTC, so the server render and every reader's browser print the same day.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

export default function BlogSearch({ posts }: { posts: Post[] }) {
  const [query, setQuery] = useState('');
  const fuse = useMemo(() => new Fuse(posts, { keys: ['title', 'description', 'tags'], threshold: 0.3 }), [posts]);
  const shown = useMemo(
    () => (query.trim() === '' ? posts : fuse.search(query).map((r) => r.item)),
    [posts, query, fuse],
  );

  return (
    <div>
      <div role="search" className="flex flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
        <div className="grid flex-1 gap-2">
          <Label htmlFor="blog-q">Search the archive</Label>
          <Input id="blog-q" type="search" placeholder="Title, topic or tag" autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <p role="status" className="text-sm text-muted-foreground sm:pb-2">
          <span className="font-mono tabular-nums">{shown.length} of {posts.length}</span> articles
        </p>
      </div>

      {shown.length > 0 ? (
        <ol className="mt-6 divide-y border-y" role="list">
          {shown.map((p) => (
            <li key={p.slug} className="grid gap-1 py-5 sm:grid-cols-[120px_1fr_auto] sm:gap-6">
              <time className="font-mono text-sm text-muted-foreground tabular-nums" dateTime={p.date}>{dateFormat.format(new Date(p.date))}</time>
              <div>
                <h2 className="text-lg font-bold leading-snug"><a href={`/blog/${p.slug}`} className="hover:text-primary">{p.title}</a></h2>
                <p className="mt-1 text-[0.9375rem] leading-relaxed text-muted-foreground">{p.description}</p>
                <p className="mt-1.5 text-xs text-muted-foreground">{p.tags.join(' · ')}</p>
              </div>
              <span className="text-sm text-muted-foreground">{p.readTime}</span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="mt-6 rounded-md border p-6">
          <h2 className="font-bold">No posts found</h2>
          <p className="mt-1 text-sm text-muted-foreground">Nothing matched that search. Try a different word.</p>
          <Button variant="outline" size="sm" className="mt-4" onClick={() => setQuery('')}>Clear the search</Button>
        </div>
      )}
    </div>
  );
}
