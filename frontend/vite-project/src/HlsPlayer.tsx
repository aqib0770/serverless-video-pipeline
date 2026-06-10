import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import './HlsPlayer.css';

interface HlsPlayerProps {
  src: string;
  poster?: string;
}

interface QualityLevel {
  index: number;
  height: number;
  label: string;
}

export default function HlsPlayer({ src, poster }: HlsPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const [levels, setLevels] = useState<QualityLevel[]>([]);
  const [currentLevel, setCurrentLevel] = useState(-1); // -1 = Auto
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    if (Hls.isSupported()) {
      const hls = new Hls({
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        xhrSetup: (xhr: XMLHttpRequest) => {
          xhr.withCredentials = true;
        },
      });
      hlsRef.current = hls;

      hls.loadSource(src);
      hls.attachMedia(video);

      hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        const qualityLevels: QualityLevel[] = data.levels.map((level, i) => ({
          index: i,
          height: level.height,
          label: `${level.height}p`,
        }));

        // Sort highest first
        qualityLevels.sort((a, b) => b.height - a.height);
        setLevels(qualityLevels);
        setCurrentLevel(-1);

        video.play().catch(() => {});
      });

      hls.on(Hls.Events.LEVEL_SWITCHED, (_event, data) => {
        // Only update display if on auto mode
        if (hlsRef.current && hlsRef.current.currentLevel === -1) {
          // Auto mode — don't update the selector, keep showing "Auto"
        } else {
          setCurrentLevel(data.level);
        }
      });

      return () => {
        hls.destroy();
        hlsRef.current = null;
      };
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      // Safari native HLS — no quality control available
      video.src = src;
      video.addEventListener('loadedmetadata', () => {
        video.play().catch(() => {});
      });
    }
  }, [src]);

  const setQuality = (levelIndex: number) => {
    if (!hlsRef.current) return;
    hlsRef.current.currentLevel = levelIndex;
    setCurrentLevel(levelIndex);
    setMenuOpen(false);
  };

  const getCurrentLabel = (): string => {
    if (currentLevel === -1) return 'Auto';
    const level = levels.find((l) => l.index === currentLevel);
    return level ? level.label : 'Auto';
  };

  return (
    <div className="player-wrapper">
      <video
        ref={videoRef}
        controls
        poster={poster}
        className="video-element"
      />

      {levels.length > 1 && (
        <div className="quality-control">
          <button
            className="quality-btn"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {getCurrentLabel()}
          </button>

          {menuOpen && (
            <div className="quality-menu">
              <button
                className={`quality-option ${currentLevel === -1 ? 'active' : ''}`}
                onClick={() => setQuality(-1)}
              >
                Auto
              </button>
              {levels.map((level) => (
                <button
                  key={level.index}
                  className={`quality-option ${currentLevel === level.index ? 'active' : ''}`}
                  onClick={() => setQuality(level.index)}
                >
                  {level.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
