"use client";

import { useEffect, useState } from "react";
import type { HowItWorksDemoCopy } from "@/lib/how-it-works";

type ScenarioId = "fresh" | "cached" | "native";

export function TranslationFlowDemo({ demo }: { demo: HowItWorksDemoCopy }) {
  const [scenarioId, setScenarioId] = useState<ScenarioId>("fresh");
  const [frameIndex, setFrameIndex] = useState(1);
  const [isPlaying, setIsPlaying] = useState(false);

  const activeScenario = demo.scenarios.find((item) => item.id === scenarioId) ?? demo.scenarios[0];
  const activeFrame = demo.frames[frameIndex] ?? demo.frames[0];
  const lastFrameIndex = demo.frames.length - 1;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      setFrameIndex((prev) => {
        if (prev >= lastFrameIndex) {
          setIsPlaying(false);
          return lastFrameIndex;
        }
        return prev + 1;
      });
    }, 1100);
    return () => window.clearInterval(timer);
  }, [isPlaying, lastFrameIndex]);

  function handleScenarioChange(next: ScenarioId) {
    setIsPlaying(false);
    setScenarioId(next);
    setFrameIndex(next === "fresh" ? 1 : lastFrameIndex);
  }

  function handlePlay() {
    setFrameIndex(0);
    setIsPlaying(true);
  }

  return (
    <div className="flow-demo">
      <div className="flow-tabs" role="tablist">
        {demo.scenarios.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={item.id === scenarioId}
            className={item.id === scenarioId ? "flow-tab is-active" : "flow-tab"}
            onClick={() => handleScenarioChange(item.id)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="frame flow-frame">
        <div className="flow-body">
          <p className="flow-summary">{activeScenario.summary}</p>

          <div className="flow-path">
            {activeScenario.path.map((stepLabel) => (
              <span key={stepLabel} className="flow-pill">
                {stepLabel}
              </span>
            ))}
          </div>

          {scenarioId === "fresh" && (
            <>
              <div className="flow-controls">
                <button
                  type="button"
                  className="flow-play"
                  disabled={isPlaying}
                  onClick={handlePlay}
                >
                  {isPlaying
                    ? demo.playingLabel
                    : frameIndex === lastFrameIndex
                      ? demo.replayLabel
                      : demo.playLabel}
                </button>
                <span className="flow-percent">
                  {demo.progressLabel} {activeFrame.progress}%
                </span>
              </div>

              <div className="flow-bar" aria-hidden="true">
                <div className="flow-bar-fill" style={{ width: `${activeFrame.progress}%` }} />
              </div>

              <div className="flow-lanes">
                {demo.laneLabels.map((label, idx) => (
                  <div key={label} className="flow-lane">
                    <span className="flow-lane-name">{label}</span>
                    <span className="flow-lane-state">{activeFrame.lanes[idx]}</span>
                  </div>
                ))}
              </div>

              <div className="flow-preview">
                <div className="zh">{activeFrame.translated}</div>
                <div className="en">{activeFrame.source}</div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
