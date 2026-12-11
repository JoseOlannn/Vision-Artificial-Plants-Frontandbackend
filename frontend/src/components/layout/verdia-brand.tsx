import Link from "next/link";

export function VerdiaBrand() {
  return (
    <Link className="wordmark" href="/" aria-label="Verdia, inicio">
      <span className="brand-leaf" aria-hidden="true" />
      verdia<span className="wordmark-dot">.</span>
    </Link>
  );
}
