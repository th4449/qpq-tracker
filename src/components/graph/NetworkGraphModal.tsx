"use client";

// src/components/graph/NetworkGraphModal.tsx
// Full-screen modal overlay that shows the NetworkGraph centered on a
// specific entity. Opens when a user clicks a Sankey node, leaderboard
// row, or any entity link that wants to show the graph popout.
//
// Props:
//   entityId  — the entity to highlight/center on in the graph
//   entityName — display name for the modal title
//   onClose   — callback to close the modal
//
// Uses a portal to render above all page content.

import { useEffect, useRef } from "react";
import { NetworkGraph } from "./NetworkGraph";
import { X } from "lucide-react";

type Props = {
  entityId: string;
  entityName: string;
  onClose: () => void;
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function NetworkGraphModal({ entityId, entityName, onClose }: Props) {
  const backdropRef = useRef<HTMLDivElement>(null);

  // Close on Escape key
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [onClose]);

  // Close on backdrop click (not on inner content)
  function handleBackdropClick(e: React.MouseEvent) {
    if (e.target === backdropRef.current) onClose();
  }

  return (
    <div
      ref={backdropRef}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-[9999] flex items-center justify-center"
      style={{ backgroundColor: "rgba(15, 25, 35, 0.85)", backdropFilter: "blur(4px)" }}
    >
      {/* Modal container */}
      <div
        className="relative w-[95vw] h-[90vh] max-w-[1600px] rounded-2xl overflow-hidden shadow-2xl"
        style={{
          background: "linear-gradient(135deg, rgba(15, 25, 35, 0.97), rgba(26, 54, 86, 0.95))",
          border: "1px solid rgba(255,255,255,0.1)",
          animation: "fadeScaleIn 0.25s ease-out",
        }}
      >
        {/* Header bar */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="text-white text-lg font-semibold tracking-tight">
              Network View
            </h2>
            <p className="text-white/50 text-sm mt-0.5">
              Showing connections for {entityName}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-white/60 hover:text-white hover:bg-white/10 transition-all"
            aria-label="Close network graph"
          >
            <X size={20} />
          </button>
        </div>

        {/* Graph area */}
        <div className="w-full h-[calc(100%-72px)]">
          <NetworkGraph initialSearch={entityName} focusEntityId={entityId} />
        </div>
      </div>

      {/* Keyframe animation for the modal entrance */}
      <style>{`
        @keyframes fadeScaleIn {
          from { opacity: 0; transform: scale(0.95); }
          to { opacity: 1; transform: scale(1); }
        }
      `}</style>
    </div>
  );
}
