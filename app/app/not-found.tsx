import Link from 'next/link';

export default function NotFound() {
  return (
    <main style={{ minHeight: '70vh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      <div>
        <h1 style={{ margin: 0 }}>Nothing to see here</h1>
        <p style={{ color: 'var(--ax-text-muted)' }}>This page doesn’t exist — the battles are back in the arena.</p>
        <Link href="/" className="ax-btn ax-btn--primary">Back to battles</Link>
      </div>
    </main>
  );
}
