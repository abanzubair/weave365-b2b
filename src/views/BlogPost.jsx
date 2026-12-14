/**
 * @file BlogPost.jsx
 * @description The granular single blog article post view. Dynamically extracts article slugs,
 * updates browser titles and meta descriptions for on-page SEO targeting, and injects Google JSON-LD
 * rich metadata scripts (BlogPosting + FAQPage schemas). Translates simple markdown body structures into
 * beautiful, premium styled layouts with tables, blockquotes, related articles, and share options.
 * 
 * @module views/BlogPost
 * @param {Object} props
 * @param {string} props.postSlug - URL slug identifier matching a published blog post
 * @param {Function} props.navigate - Application route transition callback
 * @param {Array} props.blogs - Dynamic collection of blog posts loaded from both static data and Supabase CMS
 */

import { useState, useMemo, useEffect } from 'react';
import { Calendar, Clock, User, ArrowRight, ChevronDown, ChevronLeft, ChevronRight, Search, X, Check, Share2 } from '../components/icons.jsx';
import Breadcrumb from '../components/Breadcrumb.jsx';
import { AppLink } from '../components/AppLink.jsx';
import { siteUrl } from '../config.js';
import { getStoredReferralCode, getOwnAffiliateCode } from '../utils/influencerHelpers.js';
import { getOptimizedImageUrl, getImageSrcSet, getOriginalImageUrl } from '../utils/imageOptimizer.js';
import { blogPosts as fallbackStaticBlogs } from '../data/blogPosts.js';
import '../styles/blog.css';

const slugifyCategory = (cat) => {
  if (!cat) return '';
  return cat.toLowerCase().trim().replace(/\s+/g, '-');
};

export function BlogPost({ postSlug, navigate, blogs = [] }) {
  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const handleLinkClick = (e, to, productId = null, shopName = null) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    navigate(to, productId, shopName);
  };

  const handleUniversalShare = async () => {
    let shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    if (typeof window !== 'undefined') {
      const refCode = getOwnAffiliateCode() || getStoredReferralCode();
      if (refCode) {
        try {
          const urlObj = new URL(shareUrl);
          if (!urlObj.searchParams.has('ref') && !urlObj.searchParams.has('influencer') && !urlObj.searchParams.has('affiliate')) {
            urlObj.searchParams.set('ref', refCode);
            shareUrl = urlObj.toString();
          }
        } catch (e) {
          console.error('[Share] Invalid share URL format:', e);
        }
      }
    }
    const shareData = {
      title: post?.title,
      text: post?.intro || `Check out this article on Weave365`,
      url: shareUrl,
    };

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        console.log('Share dismissed or failed:', err);
      }
    } else {
      if (typeof window !== 'undefined') {
        navigator.clipboard.writeText(shareUrl);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    }
  };

  // Scroll to top when post changes
  useEffect(() => {
    if (typeof window !== 'undefined') {
      window.scrollTo(0, 0);
    }
  }, [postSlug]);

  const post = useMemo(() => {
    const found = blogs.find((p) => p.slug === postSlug);
    if (found && found.content) return found;
    const staticFound = fallbackStaticBlogs.find((p) => p.slug === postSlug);
    if (staticFound && staticFound.content) {
      return { ...found, ...staticFound };
    }
    return found || staticFound || null;
  }, [blogs, postSlug]);

  const relatedPosts = useMemo(() => {
    if (!post) return [];
    const sameCategory = blogs.filter((p) => p.slug !== post.slug && p.category === post.category);
    if (sameCategory.length >= 4) return sameCategory.slice(0, 4);
    const others = blogs.filter((p) => p.slug !== post.slug && p.category !== post.category);
    return [...sameCategory, ...others].slice(0, 4);
  }, [blogs, post]);

  const { prevPost, nextPost } = useMemo(() => {
    if (!post || blogs.length === 0) return { prevPost: null, nextPost: null };
    const currentIndex = blogs.findIndex((p) => p.slug === post.slug);
    return {
      prevPost: currentIndex > 0 ? blogs[currentIndex - 1] : null,
      nextPost: currentIndex < blogs.length - 1 ? blogs[currentIndex + 1] : null
    };
  }, [blogs, post]);

  const allTags = useMemo(() => {
    const tagsSet = new Set();
    blogs.forEach((p) => {
      if (p.tag) {
        const parts = p.tag.split(/[,|]+/).map(t => t.trim()).filter(Boolean);
        parts.forEach(t => tagsSet.add(t));
      }
    });
    
    const defaultTags = [
      'Banarasi Sarees',
      'Wholesale Saree',
      'B2B Supplier',
      'Katan Silk',
      'Organza Saree',
      'Boutique Growth',
      'Saree Reseller',
      'Varanasi Weavers',
      'Meenakari Saree',
      'Soft Silk',
      'Bridal Collection'
    ];
    
    if (tagsSet.size < 4) {
      defaultTags.forEach(t => tagsSet.add(t));
    }
    
    return Array.from(tagsSet).slice(0, 15).sort();
  }, [blogs]);

  // Dynamic Browser Tab Title & Meta Description SEO injection
  useEffect(() => {
    if (!post || typeof window === 'undefined') return;

    // Update document title tag
    const originalTitle = document.title;
    document.title = post.metaTitle || `${post.title} | Weave 365`;

    // Update meta description tag
    let metaDesc = document.querySelector('meta[name="description"]');
    const originalDesc = metaDesc ? metaDesc.getAttribute('content') : '';
    const newDesc = post.metaDescription || post.intro || '';
    
    if (metaDesc) {
      metaDesc.setAttribute('content', newDesc);
    } else {
      metaDesc = document.createElement('meta');
      metaDesc.name = 'description';
      metaDesc.content = newDesc;
      document.head.appendChild(metaDesc);
    }

    // Clean up to avoid leaking custom metadata to other pages on routing
    return () => {
      document.title = originalTitle;
      if (metaDesc) {
        if (originalDesc) {
          metaDesc.setAttribute('content', originalDesc);
        } else {
          metaDesc.remove();
        }
      }
    };
  }, [post]);

  // Google JSON-LD Structural Rich Schema (Article + FAQ Page + BreadcrumbList) injection
  useEffect(() => {
    if (!post || typeof window === 'undefined') return;

    const currentUrl = `${window.location.origin}/blog/${post.slug}`;

    // 1. Google Article Schema
    const articleSchema = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      "headline": post.title,
      "description": post.metaDescription || post.intro,
      "image": post.image,
      "author": {
        "@type": "Person",
        "name": post.author || "Weave 365 Editorial Team"
      },
      "publisher": {
        "@type": "Organization",
        "name": "Weave 365",
        "logo": {
          "@type": "ImageObject",
          "url": `${siteUrl}/favicon.png`
        }
      },
      "datePublished": post.date || new Date().toISOString(),
      "mainEntityOfPage": {
        "@type": "WebPage",
        "@id": currentUrl
      }
    };

    const articleScript = document.createElement('script');
    articleScript.type = 'application/ld+json';
    articleScript.id = 'blog-article-ld-json';
    articleScript.text = JSON.stringify(articleSchema);
    document.head.appendChild(articleScript);

    // 2. Google FAQPage Rich Accordion Snippet Schema
    let faqScript = null;
    if (post.faqs && post.faqs.length > 0) {
      const faqSchema = {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        "mainEntity": post.faqs.map(faq => ({
          "@type": "Question",
          "name": faq.q,
          "acceptedAnswer": {
            "@type": "Answer",
            "text": faq.a
          }
        }))
      };

      faqScript = document.createElement('script');
      faqScript.type = 'application/ld+json';
      faqScript.id = 'blog-faq-ld-json';
      faqScript.text = JSON.stringify(faqSchema);
      document.head.appendChild(faqScript);
    }

    // Clean up injected rich scripts to prevent duplicates or crawler confusion
    return () => {
      const oldArticleScript = document.getElementById('blog-article-ld-json');
      if (oldArticleScript) oldArticleScript.remove();
      const oldFaqScript = document.getElementById('blog-faq-ld-json');
      if (oldFaqScript) oldFaqScript.remove();
    };
  }, [post]);

  // Helper to parse markdown links and bold formatting, converting them to React elements
  const renderTextWithLinks = (text) => {
    if (typeof text !== 'string') return text;
    
    // Pattern to match markdown links: [label](url) OR bold text: **text**
    const regex = /\[([^\]]+)\]\(([^)]+)\)|\*\*([^*]+)\*\*/g;
    const parts = [];
    let lastIndex = 0;
    let match;
    
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.substring(lastIndex, match.index));
      }
      
      const [_, linkLabel, linkUrl, boldText] = match;
      
      if (linkLabel && linkUrl) {
        const isInternal = linkUrl.startsWith('/');
        if (isInternal) {
          const targetRoute = linkUrl.substring(1);
          parts.push(
            <a
              key={match.index}
              href={linkUrl}
              onClick={(e) => handleLinkClick(e, targetRoute)}
              className="seo-inline-link"
            >
              {linkLabel}
            </a>
          );
        } else {
          parts.push(
            <a
              key={match.index}
              href={linkUrl}
              target="_blank"
              rel="noreferrer"
              className="seo-inline-link"
            >
              {linkLabel}
            </a>
          );
        }
      } else if (boldText) {
        parts.push(<strong key={match.index}>{boldText}</strong>);
      }
      
      lastIndex = regex.lastIndex;
    }
    
    if (lastIndex < text.length) {
      parts.push(text.substring(lastIndex));
    }
    return parts.length > 0 ? parts : text;
  };

  // Custom parser to translate simple markdown body blocks into beautiful styled JSX elements
  const parseContentBlocks = (rawContent) => {
    if (!rawContent) return null;
    const normalized = rawContent.replace(/\r\n/g, '\n');
    const blocks = normalized.split('\n\n');

    const groupedBlocks = [];
    let currentList = null; // { type: 'ol' | 'ul', items: [] }

    const parseListItems = (blockText, listType) => {
      const lines = blockText.split('\n');
      const items = [];
      lines.forEach((line) => {
        const isListItem = listType === 'ol' ? /^\s*\d+\.\s/.test(line) : /^\s*-\s/.test(line);
        if (isListItem) {
          const regex = listType === 'ol' ? /^\s*\d+\.\s/ : /^\s*-\s/;
          const cleanText = line.replace(regex, '').trim();
          items.push({ text: cleanText, sublines: [] });
        } else {
          const cleanText = line.trim();
          if (cleanText) {
            if (items.length > 0) {
              items[items.length - 1].sublines.push(cleanText);
            } else {
              items.push({ text: cleanText, sublines: [] });
            }
          }
        }
      });
      return items;
    };

    blocks.forEach((block) => {
      const trimmed = block.trim();
      if (!trimmed) return;

      const isBullet = trimmed.startsWith('- ');
      const isNumbered = /^\d+\.\s/.test(trimmed);

      if (isBullet) {
        const items = parseListItems(trimmed, 'ul');
        if (currentList && currentList.type === 'ul') {
          currentList.items.push(...items);
        } else {
          if (currentList) {
            groupedBlocks.push(currentList);
          }
          currentList = { type: 'ul', items };
        }
      } else if (isNumbered) {
        const items = parseListItems(trimmed, 'ol');
        if (currentList && currentList.type === 'ol') {
          currentList.items.push(...items);
        } else {
          if (currentList) {
            groupedBlocks.push(currentList);
          }
          currentList = { type: 'ol', items };
        }
      } else {
        if (currentList) {
          groupedBlocks.push(currentList);
          currentList = null;
        }
        groupedBlocks.push({ type: 'raw', content: trimmed });
      }
    });

    if (currentList) {
      groupedBlocks.push(currentList);
    }

    return groupedBlocks.map((block, idx) => {
      if (block.type === 'ul') {
        return (
          <ul key={idx}>
            {block.items.map((item, lIdx) => (
              <li key={lIdx}>
                <div>{renderTextWithLinks(item.text)}</div>
                {item.sublines.length > 0 && (
                  <div className="list-item-details" style={{ marginTop: '0.25rem', opacity: 0.9, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', paddingLeft: '1rem', color: 'var(--color-text-muted)' }}>
                    {item.sublines.map((sub, sIdx) => (
                      <p key={sIdx} style={{ margin: '0.25rem 0 0 0' }}>{renderTextWithLinks(sub)}</p>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        );
      }

      if (block.type === 'ol') {
        return (
          <ol key={idx}>
            {block.items.map((item, lIdx) => (
              <li key={lIdx}>
                <div>{renderTextWithLinks(item.text)}</div>
                {item.sublines.length > 0 && (
                  <div className="list-item-details" style={{ marginTop: '0.25rem', opacity: 0.9, fontSize: 'var(--text-sm)', fontWeight: 'var(--fw-small)', paddingLeft: '1rem', color: 'var(--color-text-muted)' }}>
                    {item.sublines.map((sub, sIdx) => (
                      <p key={sIdx} style={{ margin: '0.25rem 0 0 0' }}>{renderTextWithLinks(sub)}</p>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
        );
      }

      const trimmed = block.content;

      // H2 Headers
      if (trimmed.startsWith('## ')) {
        const text = trimmed.substring(3).trim();
        return <h2 key={idx}>{renderTextWithLinks(text)}</h2>;
      }

      // H3 Headers
      if (trimmed.startsWith('### ')) {
        const text = trimmed.substring(4).trim();
        return <h3 key={idx}>{renderTextWithLinks(text)}</h3>;
      }

      // Horizontal Divider
      if (trimmed === '---') {
        return <hr key={idx} />;
      }

      // Table Parser
      if (trimmed.startsWith('|')) {
        const rows = trimmed.split('\n').filter(Boolean);
        const headers = rows[0]
          .split('|')
          .slice(1, -1)
          .map((h) => h.trim());
        
        // Skip rows[1] which contains table align specs like :--- | :---
        const dataRows = rows.slice(2);

        return (
          <div className="table-responsive-wrapper" key={idx} style={{ overflowX: 'auto', width: '100%' }}>
            <table>
              <thead>
                <tr>
                  {headers.map((h, hIdx) => (
                    <th key={hIdx}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {dataRows.map((r, rIdx) => {
                  const cells = r
                    .split('|')
                    .slice(1, -1)
                    .map((c) => c.trim());
                  return (
                    <tr key={rIdx}>
                      {cells.map((c, cIdx) => (
                        <td key={cIdx}>{renderTextWithLinks(c)}</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      }

      // AEO Quick Answer Box
      if (trimmed.startsWith('> **AEO Quick Answer:**') || trimmed.startsWith('> **Quick Answer:**')) {
        const cleanContent = trimmed.replace(/^>\s*\*\*(AEO Quick Answer|Quick Answer):\*\*\s*/i, '').trim();
        return (
          <div key={idx} className="aeo-quick-answer-card">
            <div className="aeo-badge">
              <span className="aeo-icon">💡</span>
              <span className="aeo-label">Quick Answer & Summary</span>
            </div>
            <p className="aeo-text">{renderTextWithLinks(cleanContent)}</p>
          </div>
        );
      }

      // Blockquotes
      if (trimmed.startsWith('> ')) {
        const quoteText = trimmed.substring(2).trim();
        return <blockquote key={idx}>{renderTextWithLinks(quoteText)}</blockquote>;
      }

      // Standard Paragraph
      return <p key={idx}>{renderTextWithLinks(trimmed)}</p>;
    });
  };

  const breadcrumbItems = useMemo(() => {
    if (!post) return [];
    return [
      { name: 'Home', url: '/', route: 'home' },
      { name: 'Insights & Blogs', url: '/blog', route: 'blog' },
      ...(post.category ? [{
        name: post.category,
        url: `/blog/category/${slugifyCategory(post.category)}`,
        route: 'blog',
        routeVal: `category/${slugifyCategory(post.category)}`
      }] : []),
      { name: post.title }
    ];
  }, [post]);

  const absoluteImageUrl = useMemo(() => {
    if (!post?.image) return '';
    if (post.image.startsWith('http')) return post.image;
    const origin = typeof window !== 'undefined' ? window.location.origin : siteUrl;
    return `${origin}${post.image.startsWith('/') ? '' : '/'}${post.image}`;
  }, [post]);

  if (!post) {
    return (
      <div className="blog-list-container text-center" style={{ padding: '12rem 5% 8rem' }}>
        <h1 style={{ fontFamily: "var(--font-hero-heading)", color: "var(--blog-gold-dark)", fontWeight: 'var(--h1-weight)', marginBottom: '1.5rem' }}>Article Not Found</h1>
        <p className="blog-list-subtitle" style={{ marginBottom: '3rem' }}>The blog post you are looking for may have been moved or renamed.</p>
        <AppLink to="blog" className="blog-filter-btn active" navigate={navigate} style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
          Return to Blog List
        </AppLink>
      </div>
    );
  }

  return (
    <div className="blog-post-page">
      <Breadcrumb items={breadcrumbItems} navigate={navigate} contained={true} />



      {/* Hero Header Section */}
      <section className="blog-post-hero">
        <div className="blog-post-hero-overlay"></div>
        <img 
          src={getOptimizedImageUrl(post.image, 'detail')} 
          srcSet={getImageSrcSet(post.image, ['listing', 'detail'])}
          sizes="100vw"
          alt={post.title} 
          className="blog-post-hero-bg" 
          fetchPriority="high"
          decoding="async"
          onError={(e) => {
            const fallback = getOriginalImageUrl(post.image);
            if (fallback && e.currentTarget.src !== fallback) {
              e.currentTarget.src = fallback;
              e.currentTarget.removeAttribute('srcset');
            }
          }}
        />
        
        <div className="blog-post-hero-content">
          <span className="post-category-tag">{post.category}</span>
          <h1>{post.title}</h1>
          
          <div className="post-meta-strip-white">
            <span className="post-meta-item">
              <User size={14} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'middle' }} /> {post.author}
            </span>
            <span className="meta-divider"></span>
            <span className="post-meta-item">
              <Calendar size={14} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'middle' }} /> {post.date}
            </span>
            <span className="meta-divider"></span>
            <span className="post-meta-item">
              <Clock size={14} style={{ marginRight: '6px', display: 'inline', verticalAlign: 'middle' }} /> {post.readTime}
            </span>
          </div>
        </div>
      </section>

      {/* Main Split Layout */}
      <div className="blog-post-main-container">
        {/* Left Rich Text Column */}
        <article className="blog-post-body-panel">
          <p className="post-intro-paragraph">{post.intro}</p>
          <div className="article-rich-text">
            {parseContentBlocks(post.content)}
          </div>

          {/* Share Article Widget */}
          <div className="blog-post-share-section">
            <span className="share-title">Share this article:</span>
            <div className="share-buttons-container">
              <button type="button"
                onClick={handleUniversalShare}
                className={`share-btn universal-share ${copied ? 'copied' : ''}`}
                title="Share Article"
              >
                {copied ? <Check size={16} /> : <Share2 size={16} />}
                <span>{copied ? 'Link Copied!' : 'Share'}</span>
              </button>
            </div>
          </div>
        </article>

        {/* Right Sticky Sidebar Widget Column */}
        <aside className="blog-sidebar-panel">
          {/* Sleek Search Bar */}
          <div className="sidebar-search-container" style={{ background: 'var(--color-bg-surface)' }}>
            <Search className="search-icon" size={16} />
            <input
              type="text"
              placeholder="Search articles..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && searchQuery.trim()) {
                  if (e.isComposing || e.keyCode === 229) return;
                  navigate('blog', `?search=${encodeURIComponent(searchQuery.trim())}`);
                }
              }}
              className="sidebar-search-input"
            />
            {searchQuery && (
              <button type="button" className="search-clear-btn" onClick={() => setSearchQuery('')}>
                <X size={14} />
              </button>
            )}
          </div>

          {/* Blog Category Widget */}
          <div className="sidebar-widget sidebar-category-widget">
            <h3>Blog Category</h3>
            <ul className="sidebar-category-list">
              {['Wholesale Guides', 'Reseller Business', 'Banarasi Insights', 'Business Growth'].map((cat) => (
                <li key={cat}>
                  <a
                    href={`/blog?category=${cat}`}
                    onClick={(e) => handleLinkClick(e, 'blog', `?category=${cat}`)}
                    className={post.category === cat ? 'active' : ''}
                  >
                    <span className="sidebar-cat-dot" />
                    {cat}
                  </a>
                </li>
              ))}
            </ul>
            <AppLink
              to="blog"
              className="sidebar-all-blogs-btn"
              navigate={navigate}
              style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '4px', border: 'none', background: 'none' }}
            >
              All Blogs <ArrowRight size={14} />
            </AppLink>
          </div>

          {/* Recent Posts Widget */}
          <div className="sidebar-widget sidebar-recent-widget">
            <h3>Recent Posts</h3>
            <div className="sidebar-recent-list">
              {blogs
                .filter((p) => p.slug !== post.slug)
                .slice(0, 4)
                .map((rp) => (
                  <a
                    key={rp.slug}
                    className="sidebar-recent-item"
                    href={`/blog/${rp.slug}`}
                    onClick={(e) => handleLinkClick(e, 'blog', rp.slug)}
                  >
                    <div className="sidebar-recent-thumb">
                      <img src={rp.image} alt={rp.title} loading="lazy" />
                    </div>
                    <div className="sidebar-recent-info">
                      <span className="sidebar-recent-title">{rp.title}</span>
                      <span className="sidebar-recent-date">{rp.date}</span>
                    </div>
                  </a>
                ))}
            </div>
          </div>

          {/* Tags Widget */}
          {allTags.length > 0 && (
            <div className="sidebar-widget sidebar-tags-widget">
              <h3>Popular Tags</h3>
              <div className="sidebar-tags-cloud">
                {allTags.map((tag) => (
                  <a
                    key={tag}
                    href={`/blog?search=${encodeURIComponent(tag)}`}
                    onClick={(e) => handleLinkClick(e, 'blog', `?search=${encodeURIComponent(tag)}`)}
                    className="sidebar-tag-pill"
                  >
                    {tag}
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Prev / Next Navigation Widget */}
          {(prevPost || nextPost) && (
            <div className="sidebar-widget sidebar-nav-widget">
              <h3>Navigate Posts</h3>
              <div className="sidebar-nav-links">
                {prevPost ? (
                  <a
                    className="sidebar-nav-link sidebar-nav-prev"
                    href={`/blog/${prevPost.slug}`}
                    onClick={(e) => handleLinkClick(e, 'blog', prevPost.slug)}
                  >
                    <ChevronLeft size={16} className="sidebar-nav-icon" />
                    <span className="sidebar-nav-label">Previous</span>
                  </a>
                ) : <div className="sidebar-nav-placeholder" />}
                {nextPost ? (
                  <a
                    className="sidebar-nav-link sidebar-nav-next"
                    href={`/blog/${nextPost.slug}`}
                    onClick={(e) => handleLinkClick(e, 'blog', nextPost.slug)}
                  >
                    <span className="sidebar-nav-label">Next</span>
                    <ChevronRight size={16} className="sidebar-nav-icon" />
                  </a>
                ) : <div className="sidebar-nav-placeholder" />}
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Accordion FAQ Section */}
      {post.faqs && post.faqs.length > 0 && (
        <section className="w365-faq">
          <div className="w365-faq-inner">
            <div className="w365-faq-header">
              <h2 className="w365-faq-title">Frequently Asked Questions</h2>
            </div>
            <div className="w365-faq-list">
              {post.faqs.map((faq, index) => {
                const isOpen = openFaqIndex === index;
                return (
                  <div
                    key={index}
                    className={`w365-faq-item ${isOpen ? 'is-open' : ''}`}
                  >
                    <button
                      type="button"
                      className="w365-faq-trigger"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaqIndex(isOpen ? null : index)}
                    >
                      <span className="w365-faq-q-wrap">
                        <span className="w365-faq-question">{faq.q}</span>
                      </span>
                      <ChevronDown size={18} className="w365-faq-icon" aria-hidden="true" />
                    </button>
                    <div className="w365-faq-panel">
                      <div className="w365-faq-answer">
                        <p>{faq.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Related Posts Section */}
      {relatedPosts.length > 0 && (
        <section className="related-posts-section">
          <h2>Continue Reading{post.category ? ` ${post.category}` : ' More Articles'}</h2>
          <div className="blog-grid">
            {relatedPosts.map((rPost) => (
              <AppLink 
                key={rPost.slug} 
                to="blog"
                productId={rPost.slug}
                className="blog-card"
                navigate={navigate}
                style={{ textDecoration: 'none', color: 'inherit', display: 'flex', flexDirection: 'column' }}
              >
                <div className="card-img-wrapper">
                  <img 
                    src={getOptimizedImageUrl(rPost.image, 'card')}
                    srcSet={getImageSrcSet(rPost.image, ['card', 'listing'])}
                    sizes="(max-width: 768px) 90vw, (max-width: 1024px) 45vw, 380px"
                    alt={rPost.title} 
                    loading="lazy" 
                    decoding="async"
                    width={382}
                    height={200}
                    onError={(e) => {
                      const fallback = getOriginalImageUrl(rPost.image);
                      if (fallback && e.currentTarget.src !== fallback) {
                        e.currentTarget.src = fallback;
                        e.currentTarget.removeAttribute('srcset');
                      }
                    }}
                  />
                  <span className="card-category-badge">{rPost.category}</span>
                </div>
                <div className="card-info-pane">
                  <div className="post-meta-strip">
                    <span>{rPost.date}</span>
                    <span className="meta-divider"></span>
                    <span>{rPost.readTime}</span>
                  </div>
                  <h3>{rPost.title}</h3>
                  <p>{rPost.intro}</p>
                  <span 
                    className="read-more-link"
                    style={{ marginTop: 'auto', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                  >
                    Read Guide <ArrowRight size={14} />
                  </span>
                </div>
              </AppLink>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
