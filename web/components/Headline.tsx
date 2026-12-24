"use client";

import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { useRef } from "react";

gsap.registerPlugin(useGSAP);

export default function Headline() {
  const line = useRef<SVGPathElement>(null);

  useGSAP(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    gsap.to(line.current, {
      strokeDashoffset: 0,
      duration: still ? 0 : 0.9,
      delay: still ? 0 : 0.5,
      ease: "power2.inOut",
    });
  });

  return (
    <h1 className="text-[clamp(2.1rem,8.4vw,3.6rem)] leading-[1.05] font-bold tracking-[-0.035em] text-balance lg:text-[clamp(2.6rem,4.6vw,3.6rem)]">
      <span className="block">
        Paste the wall of <span className="text-alarm">red</span>.
      </span>{" "}
      <span className="relative inline-block pb-[0.14em]">
        Read what broke.
        <svg
          aria-hidden="true"
          viewBox="0 0 400 12"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-[0.14em] w-full overflow-visible"
        >
          <path
            ref={line}
            d="M3 8 C 90 2, 210 2, 397 6"
            pathLength={1}
            strokeDasharray={1}
            strokeDashoffset={1}
            className="fill-none stroke-calm"
            strokeWidth={5}
          />
        </svg>
      </span>
    </h1>
  );
}
