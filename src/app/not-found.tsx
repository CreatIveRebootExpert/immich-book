import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto mt-[20vh] max-w-md px-4 text-center">
      <h1 className="mb-2 text-2xl font-semibold">Nicht gefunden</h1>
      <p className="mb-4 text-muted">Diese Seite gibt es nicht, oder sie gehört einem anderen Konto.</p>
      <Link href="/" className="btn">Zu meinen Büchern</Link>
    </main>
  );
}
