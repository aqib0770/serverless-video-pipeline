const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

interface UploadResponse {
  videoId: string;
  presignedUrl: string;
}

interface VideoStatus {
  id: string;
  title: string;
  status: "PROCESSING" | "COMPLETED" | "FAILED";
  hlsUrl?: string;
  thumbnailUrl?: string;
  createdAt?: string;
  errorMessage?: string;
}

export async function requestUpload(
  title: string,
  fileExtension: string,
): Promise<UploadResponse> {
  const res = await fetch(`${API_BASE_URL}/api/upload`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ title, fileExtension }),
    credentials: "include",
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Upload request failed (${res.status})`);
  }

  return res.json();
}

export async function uploadFileToS3(
  presignedUrl: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", presignedUrl);
    xhr.setRequestHeader("Content-Type", file.type || "video/mp4");

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`S3 upload failed (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

export async function getVideoStatus(videoId: string): Promise<VideoStatus> {
  const res = await fetch(`${API_BASE_URL}/api/videos/${videoId}`, {
    credentials: "include",
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Status check failed (${res.status})`);
  }

  return res.json();
}
