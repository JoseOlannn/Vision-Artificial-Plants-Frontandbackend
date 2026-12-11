import Image from "next/image";
import Link from "next/link";
import { HomeMotion } from "../../components/layout/home-motion";

const chapters = [
  {
    number: "01",
    label: "Identificación",
    title: "Reconoce tu cultivo",
    description:
      "Toma una foto de una hoja, tallo o fruto. Verdia compara los rasgos visibles con los cultivos que conoce y muestra qué tan segura es la identificación.",
    image: "/images/backgrounds/verdia-cultivo.webp",
    alt: "Persona con sombrero de palma que examina una planta en el campo",
    position: "62% center",
  },
  {
    number: "02",
    label: "Evaluación visual",
    title: "Observa señales de daño",
    description:
      "Revisa si la foto muestra señales compatibles con las plagas o enfermedades que contempla el modelo. Los resultados dudosos requieren revisión humana.",
    image: "/images/backgrounds/verdia-hoja.webp",
    alt: "Detalle de una hoja de jitomate con pequeñas manchas cerca de las nervaduras",
    position: "67% center",
  },
  {
    number: "03",
    label: "Orientación",
    title: "Decide qué revisar",
    description:
      "Consulta medidas orientativas de manejo integrado para saber qué observar en campo y qué pasos conviene revisar con un especialista.",
    image: "/images/backgrounds/verdia-manejo.webp",
    alt: "Manos que cuidan una planta joven en tierra de cultivo",
    position: "65% center",
  },
  {
    number: "04",
    label: "Seguimiento",
    title: "Sigue la evolución",
    description:
      "Verdia contempla un historial para consultar tus observaciones y ver cómo van cambiando tus cultivos con el tiempo.",
    image: "/images/backgrounds/verdia-seguimiento.webp",
    alt: "Hileras verdes de cultivo entre colinas al amanecer",
    position: "62% center",
  },
];

export default function HomePage() {
  return (
    <>
      <a className="skip-link" href="#contenido">Saltar al contenido</a>
      <header className="site-header">
        <nav className="navbar" aria-label="Navegación principal">
          <a className="wordmark" href="#inicio" aria-label="Verdia, inicio">
            <span className="brand-leaf" aria-hidden="true" />
            verdia<span className="wordmark-dot">.</span>
          </a>
          <div className="nav-links">
            <a href="#que-es-verdia">Qué es Verdia</a>
            <a href="#como-funciona">Cómo funciona</a>
            <Link href="/about">Acerca de</Link>
          </div>
          <Link className="nav-cta" href="/dashboard">
            Comenzar <span aria-hidden="true">↗</span>
          </Link>
        </nav>
      </header>

      <main id="contenido">
        <section id="inicio" className="hero" aria-labelledby="hero-title">
          <div className="hero-background" data-hero-background aria-hidden="true">
            <Image src="/images/backgrounds/verdia-canopy.webp" alt="" fill sizes="100vw" preload />
          </div>
          <div className="hero-shade" aria-hidden="true" />
          <div className="hero-branch hero-branch-left" data-hero-branch aria-hidden="true">
            <Image src="/images/plants/verdia-rama.webp" alt="" fill sizes="(max-width: 680px) 70vw, 49vw" />
          </div>
          <div className="hero-branch hero-branch-right" data-hero-branch aria-hidden="true">
            <Image src="/images/plants/verdia-rama.webp" alt="" fill sizes="(max-width: 680px) 68vw, 45vw" />
          </div>

          <div className="hero-content">
            <p className="eyebrow hero-eyebrow" data-hero-copy>
              <span className="status-dot" aria-hidden="true" /> Visión artificial para el campo
            </p>
            <h1 id="hero-title" data-hero-copy>Verdia<span>.</span></h1>
            <p className="hero-description" data-hero-copy>
              Conoce el estado de tus cultivos a partir de una foto.
            </p>
            <Link className="button-primary" href="/dashboard" data-hero-copy>
              Comenzar <span aria-hidden="true">↗</span>
            </Link>
          </div>

          <a className="scroll-cue" href="#que-es-verdia">
            <span className="scroll-icon" aria-hidden="true">↓</span>
            <span>Desliza para explorar</span>
          </a>
        </section>

        <section id="que-es-verdia" className="intro" aria-labelledby="intro-title">
          <div className="intro-inner">
            <p className="eyebrow"><span className="status-dot" aria-hidden="true" /> Qué es Verdia</p>
            <h2 id="intro-title">Mira de cerca<br className="desktop-break" /> <em>tus cultivos.</em></h2>
            <div className="intro-description">
              <p>Verdia es una plataforma en desarrollo para productores y técnicos. Usa visión artificial para identificar cultivos, evaluar señales visibles de daño y orientar el seguimiento en campo.</p>
              <a className="text-link" href="#como-funciona">Cómo funciona <span aria-hidden="true">↓</span></a>
            </div>
          </div>
        </section>

        <section id="como-funciona" className="chapters" aria-label="Cómo funciona Verdia">
          {chapters.map((chapter) => (
            <article className="chapter" data-chapter key={chapter.number} aria-labelledby={`chapter-${chapter.number}`}>
              <div className="chapter-photo" data-chapter-photo>
                <Image src={chapter.image} alt={chapter.alt} fill sizes="100vw" style={{ objectPosition: chapter.position }} />
              </div>
              <div className="chapter-shade" aria-hidden="true" />
              <div className="chapter-inner">
                <div className="chapter-card" data-chapter-card>
                  <div className="chapter-kicker">
                    <span className="eyebrow">{chapter.label}</span>
                    <span className="chapter-count" aria-label={`Paso ${Number(chapter.number)} de ${chapters.length}`}>
                      {chapter.number} <span aria-hidden="true">/</span> {String(chapters.length).padStart(2, "0")}
                    </span>
                  </div>
                  <h2 id={`chapter-${chapter.number}`}>{chapter.title}<span>.</span></h2>
                  <p>{chapter.description}</p>
                  <div className="chapter-progress" aria-hidden="true">
                    {chapters.map((step) => (
                      <span key={step.number} className={step.number === chapter.number ? "is-current" : undefined} />
                    ))}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </section>
      </main>

      <footer className="site-footer">
        <a className="wordmark" href="#inicio" aria-label="Verdia, inicio">
          <span className="brand-leaf" aria-hidden="true" />
          verdia<span className="wordmark-dot">.</span>
        </a>
        <p>Visión artificial para el campo.</p>
        <a className="text-link" href="#inicio">Volver arriba <span aria-hidden="true">↑</span></a>
      </footer>
      <HomeMotion />
    </>
  );
}
