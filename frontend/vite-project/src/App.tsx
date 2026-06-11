import { useState, useRef, useCallback, useEffect } from "react";
import { requestUpload, uploadFileToS3, getVideoStatus } from "./api";
import HlsPlayer from "./HlsPlayer";
import "./App.css";

type Phase =
  | "upload"
  | "uploading"
  | "processing"
  | "completed"
  | "error"
  | "rate-limited";

const ALLOWED_EXTENSIONS = ["mp4", "mov", "avi", "mkv", "webm", "wmv", "flv"];
const MAX_DURATION_SECONDS = 60;
const REPO_URL =
  import.meta.env.VITE_REPO_URL ||
  "https://github.com/aqib0770/Video-Processing-Streaming-Pipeline";

function checkVideoDuration(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    const url = URL.createObjectURL(file);
    video.src = url;

    const timeout = setTimeout(() => {
      URL.revokeObjectURL(url);
      reject(new Error("timeout"));
    }, 5000);

    video.onloadedmetadata = () => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      resolve(video.duration);
    };

    video.onerror = () => {
      clearTimeout(timeout);
      URL.revokeObjectURL(url);
      reject(new Error("metadata load failed"));
    };
  });
}

function getExtension(filename: string): string {
  return filename.split(".").pop()?.toLowerCase() || "";
}

const PIPELINE_STEPS = [
  { label: "Upload", desc: "Browser → S3 via presigned URL" },
  { label: "Trigger", desc: "S3 Event → SQS → Lambda" },
  { label: "Transcode", desc: "ECS Fargate + FFmpeg → HLS" },
  { label: "Stream", desc: "CloudFront CDN → Adaptive playback" },
];

const TECH_STACK = [
  "API Gateway",
  "Lambda",
  "S3",
  "SQS",
  "ECS Fargate",
  "DynamoDB",
  "CloudFront",
  "FFmpeg",
];

export default function App() {
  const [phase, setPhase] = useState<Phase>("upload");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [videoId, setVideoId] = useState("");
  const [hlsUrl, setHlsUrl] = useState("");
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
  const [error, setError] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, []);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    if (!selected) return;

    const ext = getExtension(selected.name);
    if (!ALLOWED_EXTENSIONS.includes(ext)) {
      setError(`Unsupported format. Allowed: ${ALLOWED_EXTENSIONS.join(", ")}`);
      return;
    }

    setError("");

    try {
      const duration = await checkVideoDuration(selected);
      if (duration > MAX_DURATION_SECONDS) {
        setError(
          `Video is too long. Maximum duration is ${MAX_DURATION_SECONDS} seconds.`,
        );
        return;
      }
    } catch {
      // If we can't read metadata, allow the upload
    }

    setFile(selected);

    if (!title) {
      setTitle(selected.name.replace(/\.[^/.]+$/, ""));
    }
  };

  const startPolling = useCallback((id: string) => {
    if (pollRef.current) clearInterval(pollRef.current);

    pollRef.current = setInterval(async () => {
      try {
        const status = await getVideoStatus(id);

        if (status.status === "COMPLETED") {
          if (pollRef.current) clearInterval(pollRef.current);
          setHlsUrl(status.hlsUrl || "");
          setThumbnailUrl(status.thumbnailUrl || "");
          setPhase("completed");
        } else if (status.status === "FAILED") {
          if (pollRef.current) clearInterval(pollRef.current);
          setError(
            status.errorMessage || "Transcoding failed. Please try again.",
          );
          setPhase("error");
        }
      } catch {
        // Silently retry
      }
    }, 5000);
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !title.trim()) return;

    setError("");
    setPhase("uploading");
    setUploadProgress(0);

    try {
      const ext = getExtension(file.name);
      const { videoId: id, presignedUrl } = await requestUpload(
        title.trim(),
        ext,
      );
      setVideoId(id);
      setVideoTitle(title.trim());

      await uploadFileToS3(presignedUrl, file, setUploadProgress);

      setPhase("processing");
      startPolling(id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Something went wrong";
      if (
        msg.toLowerCase().includes("daily upload limit") ||
        msg.toLowerCase().includes("limit reached")
      ) {
        setPhase("rate-limited");
      } else {
        setError(msg);
        setPhase("error");
      }
    }
  };

  const reset = () => {
    if (pollRef.current) clearInterval(pollRef.current);
    setPhase("upload");
    setTitle("");
    setFile(null);
    setUploadProgress(0);
    setVideoId("");
    setHlsUrl("");
    setThumbnailUrl("");
    setVideoTitle("");
    setError("");
  };

  return (
    <div className="app">
      {/* ── Header ──────────────────────────────────────── */}
      <header className="header">
        <p className="header-label">Serverless Pipeline Demo</p>
        <h1>VideoStream</h1>
        <p className="header-desc">
          A fully serverless video processing pipeline. Upload a video and watch
          it transcoded to adaptive HLS in real time — no servers, no accounts,
          everything auto-deletes in 2 hours.
        </p>
      </header>

      {/* ── Pipeline Visualization ────────────────────── */}
      {(phase === "upload" || phase === "rate-limited") && (
        <section className="pipeline-section">
          <h2 className="section-title">How it works</h2>
          <div className="pipeline-steps">
            {PIPELINE_STEPS.map((step, i) => (
              <div className="pipeline-step" key={i}>
                <span className="step-number">{i + 1}</span>
                <div>
                  <p className="step-label">{step.label}</p>
                  <p className="step-desc">{step.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ── Upload Form ───────────────────────────────── */}
      {phase === "upload" && (
        <>
          <section className="upload-section">
            <h2 className="section-title">Try it out</h2>
            <p className="section-subtitle">
              Upload a video to see the pipeline in action. Limited to 2 uploads
              per day per IP.
            </p>

            <form className="form" onSubmit={handleSubmit}>
              <div className="field">
                <label htmlFor="title">Title</label>
                <input
                  id="title"
                  type="text"
                  placeholder="Enter video title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

              <div className="field">
                <label>Video file</label>
                <div className="file-input-wrapper">
                  <label className="file-label" htmlFor="file-input">
                    <span className={file ? "file-name" : ""}>
                      {file ? file.name : "Choose a video file"}
                    </span>
                  </label>
                  <input
                    id="file-input"
                    type="file"
                    accept="video/*"
                    onChange={handleFileChange}
                  />
                </div>
              </div>

              {error && <p className="error-message">{error}</p>}

              <button
                type="submit"
                className="submit-btn"
                disabled={!file || !title.trim()}
              >
                Upload &amp; Process
              </button>
            </form>
          </section>

          <footer className="footer">
            <div className="tech-stack">
              {TECH_STACK.map((tech) => (
                <span className="tech-tag" key={tech}>
                  {tech}
                </span>
              ))}
            </div>
            <p className="footer-text">
              Built by{" "}
              <a href={REPO_URL} target="_blank" rel="noopener noreferrer">
                Aqib Ansari
              </a>{" "}
              — fully open source.
            </p>
          </footer>
        </>
      )}

      {/* ── Uploading Progress ────────────────────────── */}
      {phase === "uploading" && (
        <div className="status-section">
          <p className="status-title">{file?.name}</p>
          <p className="status-text">Uploading to S3 — {uploadProgress}%</p>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* ── Processing ────────────────────────────────── */}
      {phase === "processing" && (
        <div className="status-section">
          <p className="status-title">{videoTitle}</p>
          <p className="status-text">
            Transcoding via ECS Fargate
            <span className="dots">
              <span />
              <span />
              <span />
            </span>
          </p>
          <p className="status-hint">
            FFmpeg is generating 1080p, 720p, and 480p HLS streams. This
            typically takes 1–5 minutes.
          </p>
        </div>
      )}

      {/* ── Completed ─────────────────────────────────── */}
      {phase === "completed" && hlsUrl && (
        <div className="player-section">
          <p className="status-title">{videoTitle}</p>
          <HlsPlayer src={hlsUrl} poster={thumbnailUrl} />
          <p className="player-meta">
            Streaming via CloudFront CDN · Adaptive HLS · ID:{" "}
            {videoId.slice(0, 8)}…
          </p>
          <button className="secondary-btn" onClick={reset}>
            Upload another video
          </button>
        </div>
      )}

      {/* ── Rate Limited ──────────────────────────────── */}
      {phase === "rate-limited" && (
        <div className="rate-limit-section">
          <h2 className="section-title">Daily limit reached</h2>
          <p className="rate-limit-text">
            This is a live demo limited to 2 uploads per day per IP to keep
            costs manageable. The pipeline is fully open source — clone the repo
            and deploy your own instance with no limits.
          </p>
          <a
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="repo-btn"
          >
            View on GitHub →
          </a>
          <button className="secondary-btn" onClick={reset}>
            Back
          </button>
        </div>
      )}

      {/* ── Error ─────────────────────────────────────── */}
      {phase === "error" && (
        <div className="status-section">
          <p className="error-message">{error}</p>
          <button className="secondary-btn" onClick={reset}>
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
