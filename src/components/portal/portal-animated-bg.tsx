"use client";

export function PortalAnimatedBg({ colors }: { colors: string[] }) {
  const c = [
    colors[0] || "#6366F1",
    colors[1] || "#06B6D4",
    colors[2] || "#8B5CF6",
    colors[3] || colors[0] || "#6366F1",
  ];

  return (
    <>
      <div
        className="absolute rounded-full"
        style={{
          width: "700px",
          height: "700px",
          background: c[0],
          opacity: 0.15,
          filter: "blur(150px)",
          top: "-200px",
          left: "-100px",
          animation: "portalOrb1 25s ease-in-out infinite",
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          width: "600px",
          height: "600px",
          background: c[1],
          opacity: 0.12,
          filter: "blur(130px)",
          top: "20%",
          right: "-150px",
          animation: "portalOrb2 30s ease-in-out infinite",
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          width: "500px",
          height: "500px",
          background: c[2],
          opacity: 0.1,
          filter: "blur(120px)",
          bottom: "-100px",
          left: "25%",
          animation: "portalOrb3 20s ease-in-out infinite",
        }}
      />
      <div
        className="absolute rounded-full"
        style={{
          width: "400px",
          height: "400px",
          background: c[3],
          opacity: 0.08,
          filter: "blur(110px)",
          top: "45%",
          left: "50%",
          animation: "portalOrb4 35s ease-in-out infinite",
        }}
      />
    </>
  );
}
