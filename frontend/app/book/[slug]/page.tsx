import BookClient from './BookClient';

const API_URL =
  process.env.INTERNAL_API_URL ??
  process.env.NEXT_PUBLIC_API_URL ??
  'http://localhost:3001';

export default async function BookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const res = await fetch(`${API_URL}/public/clinics/${slug}`, { cache: 'no-store' });
  if (!res.ok) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6">
        <p className="text-neutral-600">Clinic not found.</p>
      </div>
    );
  }
  const data = await res.json();
  return <BookClient slug={slug} info={data} />;
}
