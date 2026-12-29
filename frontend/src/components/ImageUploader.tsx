import { ImagePlus, LoaderCircle, UploadCloud, X } from "lucide-react";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { uploadImageWithProgress } from "../lib/api";
import { useToast } from "../lib/useToast";
import { FoodImage } from "./FoodImage";

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

export function ImageUploader({
  endpoint,
  currentImage,
  label,
  onUploaded,
  onFileChange,
  progress: externalProgress,
  uploadError: externalError,
}: {
  endpoint?: string;
  currentImage?: string;
  label: string;
  onUploaded?: () => Promise<void> | void;
  onFileChange?: (file: File | null) => void;
  progress?: number | null;
  uploadError?: string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const previewRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState("");
  const { notify } = useToast();

  useEffect(() => {
    return () => {
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    };
  }, []);

  const clearSelection = () => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = null;
    setFile(null);
    setPreview("");
    setError("");
    setProgress(null);
    onFileChange?.(null);
  };

  const onFile = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files?.[0];
    if (!selected) return;
    if (!ACCEPTED_TYPES.has(selected.type)) {
      const message = "Choose a JPG, PNG, or WEBP image.";
      setError(message);
      notify(message, "error");
      event.target.value = "";
      return;
    }
    if (selected.size > MAX_IMAGE_SIZE) {
      const message = "Images must be 5 MB or smaller.";
      setError(message);
      notify(message, "error");
      event.target.value = "";
      return;
    }
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = URL.createObjectURL(selected);
    setPreview(previewRef.current);
    setFile(selected);
    setError("");
    setProgress(null);
    onFileChange?.(selected);
  };

  const upload = async () => {
    if (!file || !endpoint) return;
    setBusy(true);
    setError("");
    setProgress(0);
    try {
      await uploadImageWithProgress(endpoint, file, setProgress);
      clearSelection();
      notify("Image updated.");
      await onUploaded?.();
    } catch (uploadErr) {
      const message =
        uploadErr instanceof Error ? uploadErr.message : "Image upload failed.";
      setError(message);
      notify(message, "error");
    } finally {
      setBusy(false);
    }
  };

  const activeProgress = externalProgress ?? progress;
  const activeError = externalError || error;

  return (
    <div className="image-uploader">
      <div className="image-uploader-preview">
        {preview ? (
          <img src={preview} alt="Selected upload preview" />
        ) : currentImage ? (
          <FoodImage src={currentImage} alt={`${label} current image`} />
        ) : (
          <div className="image-uploader-empty"><ImagePlus size={22} /></div>
        )}
      </div>
      <div className="image-uploader-controls">
        <strong>{label}</strong>
        <span>JPG, PNG or WEBP · up to 5 MB</span>
        <div className="upload-actions">
          <label className="button button-secondary upload-select">
            <UploadCloud size={16} />
            {file ? "Change image" : "Choose image"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={onFile} />
          </label>
          {file && endpoint && (
            <button className="button button-primary" type="button" disabled={busy} onClick={upload}>
              {busy ? <LoaderCircle className="spin" size={16} /> : null}
              {busy ? "Uploading" : "Upload"}
            </button>
          )}
          {file && !busy && (
            <button className="button button-quiet" type="button" onClick={clearSelection} aria-label="Clear selected image">
              <X size={15} />
            </button>
          )}
        </div>
        {file && (
          <small className="selected-file">
            {file.name} {!endpoint ? "(uploads when you save)" : ""}
          </small>
        )}
        {activeProgress !== null && activeProgress !== undefined && (
          <div className="upload-progress" role="progressbar" aria-valuenow={activeProgress} aria-valuemin={0} aria-valuemax={100}>
            <div className="upload-progress-bar" style={{ width: `${activeProgress}%` }} />
          </div>
        )}
        {activeError && <small className="upload-error" role="alert">{activeError}</small>}
      </div>
    </div>
  );
}
