import Link from 'next/link';
import type { Metadata } from 'next';
import BookClient from './BookClient';

const API_URL =
  process.env.INTERNAL_API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001';

// Fetch per request: Next's data cache would otherwise hold a 404 for a
// newly created clinic until next revalidate. The backend's own CDN
// Cache-Control (s-maxage=3600 on 200, no-store on 404) covers caching.
export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${API_URL}/public/clinics/${slug}`, { cache: 'no-store' });
    if (res.status === 404) return { title: 'Clinic not found' };
    if (!res.ok) return { title: 'Booking temporarily unavailable' };
    const data = await res.json();
    return { title: `Book an appointment · ${data.clinic.name}` };
  } catch {
    return { title: 'Booking temporarily unavailable' };
  }
}

function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">We couldn't find that clinic</h1>
      <p className="text-sm text-neutral-600">
        The link may be wrong, or the clinic hasn't shared this page yet.
      </p>
      <Link href="/" className="text-sm text-blue-600 hover:underline">← Back to home</Link>
    </div>
  );
}

function TemporarilyUnavailable() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">Booking is temporarily unavailable</h1>
      <p className="max-w-sm text-sm text-neutral-600">
        We couldn't reach the booking service just now. Please try again in a moment.
      </p>
      <Link href="/" className="text-sm text-blue-600 hover:underline">← Back to home</Link>
    </div>
  );
}

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;

  let res: Response;
  try {
    res = await fetch(`${API_URL}/public/clinics/${slug}`, { cache: 'no-store' });
  } catch {
    // Network / DNS / backend down. Do NOT cache this; let the next request retry.
    return TemporarilyUnavailable();
  }

  if (res.status === 404) return NotFound();
  if (!res.ok) return TemporarilyUnavailable();

  const data = await res.json();
  return <BookClient slug={slug} info={data} />;
}
