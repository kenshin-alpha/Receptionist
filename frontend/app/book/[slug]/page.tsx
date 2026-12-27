import Link from 'next/link';
import type { Metadata } from 'next';
import BookClient from './BookClient';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  try {
    const res = await fetch(`${API_URL}/public/clinics/${slug}`, { next: { revalidate: 3600 } });
    if (!res.ok) return { title: 'Clinic not found' };
    const data = await res.json();
    return { title: `Book an appointment · ${data.clinic.name}` };
  } catch {
    return { title: 'Book an appointment' };
  }
}

const API_URL =
  process.env.INTERNAL_API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001';

// Clinic name / services / practitioners change rarely. Revalidate hourly
// so cold starts after an idle Neon branch don't block every page load.
export const revalidate = 3600;

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const res = await fetch(`${API_URL}/public/clinics/${slug}`, { next: { revalidate: 3600 } });
  if (!res.ok) {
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
  const data = await res.json();
  return <BookClient slug={slug} info={data} />;
}
