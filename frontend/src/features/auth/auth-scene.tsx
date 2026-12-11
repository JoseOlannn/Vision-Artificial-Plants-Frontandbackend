"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { VerdiaBrand } from "../../components/layout/verdia-brand";

type AuthDestination = "/login" | "/register" | "/dashboard";

const sceneDetails = {
  login: {
    image: "/images/backgrounds/verdia-acceso-tomates.webp",
    caption: "Una foto para mirar más de cerca.",
  },
  register: {
    image: "/images/backgrounds/verdia-registro-brotes.webp",
    caption: "Dale seguimiento a lo que crece.",
  },
};
const fallingLeaf = "/images/plants/verdia-hoja-transicion.webp";
const branch = "/images/plants/verdia-rama.webp";

const leaves = [
  [2, 96, 0, 13, -34],
  [11, 52, 145, -9, 41],
  [20, 76, 45, 10, 25],
  [31, 48, 185, -5, -55],
  [41, 83, 95, 11, -15],
  [51, 56, 25, -8, 49],
  [60, 68, 135, 10, -33],
  [69, 92, 50, -12, 55],
  [78, 52, 200, 9, 12],
  [86, 72, 75, -12, -45],
  [94, 92, 12, -17, 30],
] as const;

const AuthNavigation = createContext<((href: AuthDestination) => void) | null>(null);

export function useAuthNavigation() {
  const navigate = useContext(AuthNavigation);
  if (!navigate) throw new Error("Auth navigation requires the auth layout.");
  return navigate;
}

export function AuthScene({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const scene = pathname === "/register" ? "register" : "login";
  const [curtain, setCurtain] = useState(0);
  const [loadedImage, setLoadedImage] = useState("");
  const curtainSequence = useRef(0);
  const timers = useRef<number[]>([]);
  const { image, caption } = sceneDetails[scene];

  useEffect(() => {
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      for (const asset of [fallingLeaf, branch]) new window.Image().src = asset;
    }
    const pendingTimers = timers.current;
    return () => pendingTimers.forEach((timer) => window.clearTimeout(timer));
  }, []);

  const navigate = useCallback((href: AuthDestination) => {
    if (href === pathname) return;
    if (timers.current.length) {
      if (href !== "/dashboard") return;
      timers.current.forEach((timer) => window.clearTimeout(timer));
      timers.current.length = 0;
    }
    const changePage = () => href === "/dashboard" ? router.replace(href) : router.push(href);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      changePage();
      return;
    }

    setCurtain(++curtainSequence.current);
    timers.current.push(
      window.setTimeout(() => {
        if (window.location.pathname === pathname) changePage();
      }, href === "/dashboard" ? 790 : 390),
      window.setTimeout(() => {
        timers.current.length = 0;
        setCurtain(0);
      }, 1180),
    );
  }, [pathname, router]);

  return (
    <AuthNavigation.Provider value={navigate}>
      <main className="auth-shell" data-scene={scene}>
        <div className="auth-content">
          <header className="auth-header">
            <VerdiaBrand />
            <Link href="/" className="auth-back"><span aria-hidden="true">←</span> Volver al inicio</Link>
          </header>
          <div className="auth-inner" key={pathname}>{children}</div>
        </div>

        <div className="auth-photo" aria-hidden="true">
          <div className="auth-photo-media" key={scene} data-ready={loadedImage === image}>
            <Image src={image} alt="" fill preload sizes="(max-width: 760px) 100vw, 52vw" onLoad={() => setLoadedImage(image)} />
          </div>
          <div className="auth-photo-frame">
            <p className="auth-photo-caption">{caption}</p>
          </div>
        </div>

        {curtain > 0 && (
          <div className="auth-leaf-curtain" key={curtain} aria-hidden="true">
            <div className="auth-curtain-branch auth-curtain-branch-left">
              <Image src={branch} alt="" fill sizes="45vw" unoptimized />
            </div>
            <div className="auth-curtain-branch auth-curtain-branch-right">
              <Image src={branch} alt="" fill sizes="45vw" unoptimized />
            </div>
            {leaves.map(([x, size, delay, drift, angle]) => (
              <span className="auth-falling-leaf" key={x} style={{
                "--leaf-x": `${x}%`,
                "--leaf-size": `${size}px`,
                "--leaf-delay": `${delay}ms`,
                "--leaf-drift": `${drift}vw`,
                "--leaf-angle": `${angle}deg`,
              } as CSSProperties}>
                <Image src={fallingLeaf} alt="" fill sizes="96px" unoptimized />
              </span>
            ))}
          </div>
        )}
      </main>
    </AuthNavigation.Provider>
  );
}

export function AuthSwitchLink({ href, children }: { href: "/login" | "/register"; children: ReactNode }) {
  const navigate = useAuthNavigation();
  return (
    <Link href={href} onNavigate={(event) => {
      event.preventDefault();
      navigate(href);
    }}>
      {children}
    </Link>
  );
}
