import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-5 py-12 text-center">
      <h1 className="text-3xl font-semibold tracking-tight">Nothing here</h1>
      <p className="mt-2 text-muted">That page doesn&apos;t exist, or it was deleted.</p>
      <Link
        href="/projects"
        className="bg-accent hover:bg-accent-hover text-accent-ink mt-6 rounded-md py-3.5 font-semibold"
      >
        Go to Projects
      </Link>
    </main>
  );
}
