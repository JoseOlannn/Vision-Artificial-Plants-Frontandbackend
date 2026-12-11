"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

export function HomeMotion() {
  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();

    media.add("(prefers-reduced-motion: no-preference)", () => {
      const hero = document.querySelector(".hero");
      if (hero) {
        const branches = hero.querySelectorAll("[data-hero-branch]");
        gsap.timeline()
          .from(branches, {
            xPercent: (index) => index === 0 ? -30 : 29,
            yPercent: (index) => index === 0 ? 22 : -20,
            scale: 0.86,
            opacity: 0,
            duration: 1.5,
            ease: "power3.out",
            stagger: 0.12,
          }, 0)
          .from(hero.querySelectorAll("[data-hero-copy]"), {
            y: 22,
            opacity: 0,
            duration: 0.82,
            stagger: 0.09,
            ease: "power2.out",
          }, 0.17);

        gsap.to(hero.querySelector("[data-hero-background]"), {
          yPercent: 11,
          scale: 1.12,
          ease: "none",
          scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
        });
      }

      const stage = document.querySelector<HTMLElement>(".chapters");
      if (!stage) return;

      const chapters = Array.from(stage.querySelectorAll<HTMLElement>("[data-chapter]"));

      chapters.slice(1).forEach((chapter, index) => {
        const previous = chapters[index];
        const previousPhoto = previous.querySelector("[data-chapter-photo]");
        const previousCard = previous.querySelector("[data-chapter-card]");
        const incomingCard = chapter.querySelector("[data-chapter-card]");
        const incomingPhoto = chapter.querySelector("[data-chapter-photo]");

        // Measure from the stage because sticky steps shift while scrolling.
        gsap.timeline({
          defaults: { duration: 1, ease: "none" },
          scrollTrigger: {
            trigger: stage,
            start: () => `${index * previous.offsetHeight}px top`,
            end: () => `+=${previous.offsetHeight}`,
            scrub: true,
          },
        })
          .to(previousPhoto, { scale: 0.9, opacity: 0.58 }, 0)
          .to(previousCard, { scale: 0.88, y: -30, opacity: 0.42 }, 0)
          .from(incomingPhoto, { scale: 1.13, yPercent: -5, immediateRender: false }, 0)
          .from(incomingCard, { y: 55, opacity: 0.68, immediateRender: false }, 0);
      });
    });

    return () => media.revert();
  }, []);

  return null;
}
