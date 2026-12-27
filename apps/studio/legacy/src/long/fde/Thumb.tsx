// Thumbnail 1280x720 do vídeo longo sobre FDE.
import React from "react";
import { AbsoluteFill } from "remotion";
import { C, FONT_MONO, FONT_TITLE } from "../../theme";

export const FdeThumb: React.FC = () => (
  <AbsoluteFill style={{ backgroundColor: C.bg, fontVariantLigatures: "none" }}>
    <AbsoluteFill
      style={{
        backgroundImage: `linear-gradient(${C.grid} 2px, transparent 2px), linear-gradient(90deg, ${C.grid} 2px, transparent 2px)`,
        backgroundSize: "60px 60px",
      }}
    />
    <AbsoluteFill style={{ background: "radial-gradient(ellipse 55% 70% at 78% 50%, rgba(156,245,28,0.22), transparent 70%)" }} />
    <div style={{ position: "absolute", left: 60, top: 70, width: 700 }}>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 34, color: C.dim }}>// novo cargo com IA</div>
      <div style={{ fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 92, lineHeight: 1.02, color: "#fff", marginTop: 14 }}>
        O CARGO DE DEV QUE MAIS <span style={{ color: C.accent }}>CRESCE</span>
      </div>
      <div style={{ marginTop: 34, display: "inline-block", padding: "12px 26px", borderRadius: 16, background: C.accent, fontFamily: FONT_TITLE, fontWeight: 800, fontSize: 46, color: C.bg }}>
        8x em 1 ano
      </div>
    </div>
    <div style={{ position: "absolute", right: 50, top: 150, width: 470, textAlign: "center" }}>
      <div
        style={{
          fontFamily: FONT_TITLE,
          fontWeight: 800,
          fontSize: 250,
          lineHeight: 1,
          color: C.accent,
          textShadow: `0 0 60px ${C.accent}88`,
        }}
      >
        FDE
      </div>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 700, fontSize: 30, color: C.text, marginTop: 10 }}>Forward Deployed Engineer</div>
      <div style={{ fontFamily: FONT_MONO, fontWeight: 800, fontSize: 52, color: "#fff", marginTop: 30 }}>
        ~<span style={{ color: C.accent }}>$225k</span>/ano
      </div>
    </div>
  </AbsoluteFill>
);
