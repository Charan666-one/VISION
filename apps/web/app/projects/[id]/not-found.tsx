import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-[560px] px-6 pt-28">
      <p className="label text-ink-3">Not found</p>
      <h1 className="mt-3 font-display text-[28px] font-medium">This project does not exist, or it is not yours.</h1>
      <Link href="/projects" className="mt-6 inline-block text-[14px] text-cyan underline-offset-4 hover:underline">
        Back to my projects
      </Link>
    </div>
  );
}
