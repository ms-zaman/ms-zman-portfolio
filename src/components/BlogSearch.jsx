import { useState, useMemo } from 'react';
import Fuse from 'fuse.js';

/**
 * BlogSearch — React island for the blog list: a single search field over the
 * whole archive, then every matching post as a ruled index (date, title, read
 * time), styled by src/styles/studio-reading.css.
 *
 * Deliberately does NOT filter by tag or paginate. With 8 posts and 17 tags — 12
 * of them on exactly one post — a tag cloud was larger than the archive it
 * filtered and pushed the first article below the fold, and "Load More" hid four
 * posts behind a click for no reason. Both come back when the archive is big
 * enough to need them (roughly 25+ posts); until then, scrolling is the feature.
 *
 * Receives post metadata as a prop (no body content — keeps the payload small).
 */

const fuseOptions = {
  keys: ['title', 'description', 'tags'],
  threshold: 0.3,
  includeScore: true,
};

// UTC, so the server render and every reader's browser print the same day.
const dateFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const BlogSearch = ({ posts }) => {
  const [query, setQuery] = useState('');

  const fuse = useMemo(() => new Fuse(posts, fuseOptions), [posts]);

  const filteredPosts = useMemo(() => {
    if (query.trim() === '') {
      return [...posts].sort((a, b) => new Date(b.date) - new Date(a.date));
    }
    return fuse.search(query).map((result) => result.item);
  }, [posts, query, fuse]);

  return (
    <>
      <div className="j-search" role="search">
        <label className="label" htmlFor="j-q">Search the archive</label>
        <input
          id="j-q"
          type="search"
          placeholder="Title, topic or tag"
          autoComplete="off"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <span className="j-count" role="status">
          {filteredPosts.length} of {posts.length}<span className="sr-only"> articles shown</span>
        </span>
      </div>

      {filteredPosts.length > 0 ? (
        <ol className="j-list" role="list">
          {filteredPosts.map((post) => (
            <li className="j-row" key={post.slug}>
              <time className="j-date" dateTime={post.date}>{dateFormat.format(new Date(post.date))}</time>
              <div className="j-main">
                <h2 className="j-title"><a href={`/blog/${post.slug}`}>{post.title}</a></h2>
                <p className="j-desc">{post.description}</p>
                <p className="j-tags">{post.tags.join(' · ')}</p>
              </div>
              <span className="j-read">{post.readTime}<i aria-hidden="true">→</i></span>
            </li>
          ))}
        </ol>
      ) : (
        <div className="j-empty">
          <h2>No posts found</h2>
          <p>Nothing matched that search. Try a different word.</p>
          <button type="button" className="btn" onClick={() => setQuery('')}>Clear the search</button>
        </div>
      )}
    </>
  );
};

export default BlogSearch;
