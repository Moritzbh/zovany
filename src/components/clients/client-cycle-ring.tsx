"use client";

interface Phase {
  key: string;
  label: string;
  color: string;
  status: "completed" | "active" | "pending";
}

interface ClientCycleRingProps {
  phases: Phase[];
  activePhase: string;
  onPhaseClick: (key: string) => void;
}

const COLOR_MAP: Record<string, { stroke: string; fill: string }> = {
  indigo: { stroke: "#6366f1", fill: "#eef2ff" },
  violet: { stroke: "#8b5cf6", fill: "#f5f3ff" },
  emerald: { stroke: "#10b981", fill: "#ecfdf5" },
  orange: { stroke: "#f97316", fill: "#fff7ed" },
  amber: { stroke: "#f59e0b", fill: "#fffbeb" },
  blue: { stroke: "#3b82f6", fill: "#eff6ff" },
};

function getColorPair(color: string) {
  return COLOR_MAP[color] || COLOR_MAP.indigo;
}

export function ClientCycleRing({
  phases,
  activePhase,
  onPhaseClick,
}: ClientCycleRingProps) {
  const size = 200;
  const center = size / 2;
  const radius = 78;
  const normalWidth = 10;
  const activeWidth = 16;
  const gapAngle = 6; // degrees gap between segments
  const totalGap = gapAngle * phases.length;
  const availableAngle = 360 - totalGap;
  const segmentAngle = availableAngle / phases.length;

  const activeIndex = phases.findIndex((p) => p.key === activePhase);
  const activePhaseData = phases[activeIndex];
  const phaseNumber = activeIndex + 1;

  function polarToCartesian(angleDeg: number, r: number) {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    return {
      x: center + r * Math.cos(rad),
      y: center + r * Math.sin(rad),
    };
  }

  function describeArc(startAngle: number, endAngle: number) {
    const start = polarToCartesian(endAngle, radius);
    const end = polarToCartesian(startAngle, radius);
    const largeArc = endAngle - startAngle > 180 ? 1 : 0;
    return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${largeArc} 0 ${end.x} ${end.y}`;
  }

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="w-[180px] h-[180px]"
        role="img"
        aria-label="Zyklus-Fortschritt"
      >
        {phases.map((phase, i) => {
          const startAngle = i * (segmentAngle + gapAngle);
          const endAngle = startAngle + segmentAngle;
          const isActive = phase.key === activePhase;
          const colors = getColorPair(phase.color);
          const strokeWidth = isActive ? activeWidth : normalWidth;
          const opacity =
            phase.status === "pending" ? 0.35 : phase.status === "completed" ? 0.85 : 1;

          return (
            <g key={phase.key}>
              <path
                d={describeArc(startAngle, endAngle)}
                fill="none"
                stroke={colors.stroke}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                opacity={opacity}
                className={`cursor-pointer transition-all duration-300 ${
                  isActive ? "animate-[pulse-ring_2s_ease-in-out_infinite]" : ""
                }`}
                onClick={() => onPhaseClick(phase.key)}
              />
              {/* Completed checkmark dot */}
              {phase.status === "completed" && (
                <circle
                  cx={
                    polarToCartesian(startAngle + segmentAngle / 2, radius).x
                  }
                  cy={
                    polarToCartesian(startAngle + segmentAngle / 2, radius).y
                  }
                  r={4}
                  fill="#22c55e"
                />
              )}
            </g>
          );
        })}

        {/* Center text */}
        <text
          x={center}
          y={center - 8}
          textAnchor="middle"
          className="fill-slate-800 text-[14px] font-semibold"
          style={{ fontSize: "14px", fontWeight: 600 }}
        >
          {activePhaseData?.label ?? ""}
        </text>
        <text
          x={center}
          y={center + 12}
          textAnchor="middle"
          className="fill-slate-400 text-[11px]"
          style={{ fontSize: "11px" }}
        >
          Phase {phaseNumber} von {phases.length}
        </text>
      </svg>
    </div>
  );
}
