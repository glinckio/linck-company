import React from "react";
import { AbsoluteFill } from "remotion";
import { C } from "../theme";

export const Background: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg }}>
    <AbsoluteFill
      style={{
        backgroundImage: `linear-gradient(${C.grid} 2px, transparent 2px), linear-gradient(90deg, ${C.grid} 2px, transparent 2px)`,
        backgroundSize: "90px 90px",
        backgroundPosition: "-1px -1px",
      }}
    />
    <AbsoluteFill
      style={{
        background:
          "radial-gradient(ellipse 70% 22% at 50% 0%, rgba(156,245,28,0.18), transparent 70%)",
      }}
    />
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse 90% 60% at 50% 55%, transparent 40%, rgba(0,0,0,0.65))",
      }}
    />
  </AbsoluteFill>
);
