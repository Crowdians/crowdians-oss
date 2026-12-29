"use client";

import { useEffect } from "react";

export function Reveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-reveal", "shown");
        observer.unobserve(entry.target);
      }
    });
    const targets = document.querySelectorAll('[data-reveal=""]');
    for (const el of targets) {
      if (el.getBoundingClientRect().top < innerHeight) continue;
      el.setAttribute("data-reveal", "waiting");
      observer.observe(el);
    }
    return () => {
      observer.disconnect();
      for (const el of targets) el.setAttribute("data-reveal", "");
    };
  }, []);
  return null;
}
