#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Example: Upload a video to the pipeline and wait for transcoding to finish.
#
# Usage:
#   export API_BASE="https://your-api-id.execute-api.region.amazonaws.com"
#   bash examples/upload.sh path/to/video.mp4 "My Title"
# ---------------------------------------------------------------------------
set -euo pipefail

API_BASE="${API_BASE:?API_BASE must be set}"
FILE="${1:?Usage: $0 <video-file> [title]}"
TITLE="${2:-Untitled}"

echo "=== Step 1: Request upload URL ==="
RESP=$(curl -s "$API_BASE/api/upload" \
  -H "Content-Type: application/json" \
  -d "$(jq -n --arg t "$TITLE" --arg e "${FILE##*.}" '{title: $t, fileExtension: $e}')")

VIDEO_ID=$(echo "$RESP" | jq -r '.videoId')
PRESIGNED_URL=$(echo "$RESP" | jq -r '.presignedUrl')

echo "videoId: $VIDEO_ID"

echo "=== Step 2: Upload file to S3 ==="
curl -sS -X PUT -T "$FILE" "$PRESIGNED_URL"
echo ""

echo "=== Step 3: Poll status ==="
while true; do
  STATUS=$(curl -s "$API_BASE/api/videos/$VIDEO_ID" | jq -r '.status // "PROCESSING"')
  echo "Status: $STATUS"

  if [ "$STATUS" = "COMPLETED" ]; then
    HLS_URL=$(curl -s "$API_BASE/api/videos/$VIDEO_ID" | jq -r '.hlsUrl')
    echo ""
    echo "=== Done! ==="
    echo "HLS URL: $HLS_URL"
    break
  fi

  sleep 5
done
