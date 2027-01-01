import '../styles/productSkeleton.css';

export default function BlogListSkeleton() {
  return (
    <div
      aria-hidden="true"
      style={{
        minHeight: '80vh',
        maxWidth: '1400px',
        margin: '0 auto',
        padding: '2rem 1.5rem',
        boxSizing: 'border-box',
      }}
    >
      <div
        className="skeleton-shimmer"
        style={{ height: '36px', width: '280px', maxWidth: '100%', borderRadius: 'var(--radius-sm)', marginBottom: '1rem' }}
      />
      <div
        className="skeleton-shimmer"
        style={{ height: '20px', width: '420px', maxWidth: '100%', borderRadius: 'var(--radius-sm)', marginBottom: '2.5rem' }}
      />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '2rem' }}>
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <div
            key={i}
            className="skeleton-shimmer"
            style={{ height: '360px', borderRadius: 'var(--radius-md)' }}
          />
        ))}
      </div>
    </div>
  );
}
