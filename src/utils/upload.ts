// File upload utilities for direct-to-S3 media uploads
import type { ImagePickerAsset } from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { SaveFormat } from 'expo-image-manipulator';
import mediaService, { MediaPurpose, EntityType } from '../services/mediaService';

// ─────────────────────────────────────────────────────────────
// TYPES
// ─────────────────────────────────────────────────────────────

export interface UploadOptions {
    uri: string;           // Local file URI from ImagePicker
    blob?: Blob;           // Pre-fetched bytes — reused so we don't fetch `uri` twice
    uploadUrl: string;     // Presigned PUT URL
    contentType: string;   // MIME type
    onProgress?: (progress: number) => void;
}

export interface UploadResult {
    success: boolean;
    error?: string;
}

export interface MediaUploadOptions {
    asset: ImagePickerAsset;
    entityType: EntityType;
    entityId: string;
    purpose: MediaPurpose;
    onProgress?: (progress: number) => void;
}

export interface RetryConfig {
    maxRetries: number;
    backoffMs: number;
}

// ─────────────────────────────────────────────────────────────
// S3 UPLOAD FUNCTION
// ─────────────────────────────────────────────────────────────

/**
 * Upload file to S3 using presigned PUT URL.
 * Uses fetch API for cross-platform compatibility (works on web).
 *
 * CRITICAL: This function NEVER sends data to backend APIs.
 *           Only direct-to-S3 PUT requests.
 */
export async function uploadToS3(options: UploadOptions): Promise<UploadResult> {
    const { uri, blob: providedBlob, uploadUrl, contentType, onProgress } = options;

    try {
        // Reuse the already-read bytes when the caller passes them. A second fetch
        // of the on-device crop output's blob: URL can return an empty body on iOS
        // WebKit, so avoid re-fetching when we already have the blob.
        const blob = providedBlob ?? await (await fetch(uri)).blob();

        await new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', uploadUrl);
            xhr.setRequestHeader('Content-Type', contentType);
            if (onProgress) {
                xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
                };
            }
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else reject(new Error(`Upload failed with status ${xhr.status}: ${xhr.responseText}`));
            };
            xhr.onerror = () => reject(new Error('Network error during upload'));
            xhr.send(blob);
        });

        if (onProgress) onProgress(100);
        return { success: true };
    } catch (err) {
        return {
            success: false,
            error: err instanceof Error ? err.message : 'Upload failed',
        };
    }
}



// ─────────────────────────────────────────────────────────────
// DOWNSCALE (large originals only)
// ─────────────────────────────────────────────────────────────

const UPLOAD_MAX_EDGE = 3072; // generous cap — quality-first, still trims big phone photos
const UPLOAD_QUALITY = 0.9;

/**
 * Shrink an oversized image before upload (resize-only, NO crop). A large phone
 * photo (~4000px, several MB) becomes much smaller at a long edge no phone or
 * tablet can out-resolve, so there is no visible quality loss on-device.
 * Returns the asset unchanged when it is already within the cap, or if resizing
 * fails — it never blocks the upload. Images only; videos use uploadVideoFlow.
 * In-app cropper outputs (≤1620px) are already under the cap, so they pass through.
 */
async function downscaleIfLarge(asset: ImagePickerAsset): Promise<ImagePickerAsset> {
    try {
        const w = asset.width ?? 0;
        const h = asset.height ?? 0;
        const longEdge = Math.max(w, h);
        if (!longEdge || longEdge <= UPLOAD_MAX_EDGE) return asset;

        const resize = w >= h ? { width: UPLOAD_MAX_EDGE } : { height: UPLOAD_MAX_EDGE };
        const IM = ImageManipulator as any;
        let out: { uri: string; width: number; height: number };
        if (typeof IM.manipulate === 'function') {
            // SDK 52+ context API
            const ref = await IM.manipulate(asset.uri).resize(resize).renderAsync();
            out = await ref.saveAsync({ compress: UPLOAD_QUALITY, format: SaveFormat.JPEG });
        } else {
            // legacy API fallback
            out = await IM.manipulateAsync(asset.uri, [{ resize }], { compress: UPLOAD_QUALITY, format: SaveFormat.JPEG });
        }

        let fileSize = asset.fileSize;
        try { const r = await fetch(out.uri); fileSize = (await r.blob()).size; } catch { /* keep prior size */ }
        return { ...asset, uri: out.uri, width: out.width, height: out.height, mimeType: 'image/jpeg', fileSize };
    } catch {
        return asset; // never block the upload on a resize failure
    }
}

// ─────────────────────────────────────────────────────────────
// UPLOAD FLOW ORCHESTRATOR
// ─────────────────────────────────────────────────────────────

/**
 * Complete upload flow: presign → upload → return CDN URL.
 * This is the main function UI components should call.
 */
export async function uploadMediaFlow(
    options: MediaUploadOptions
): Promise<{ success: boolean; url?: string; error?: string }> {
    const { entityType, entityId, purpose, onProgress } = options;
    const asset = await downscaleIfLarge(options.asset);

    const mimeType = asset.mimeType || 'application/octet-stream';

    // Read the bytes ONCE here. This blob is BOTH the authoritative file size for
    // the presign AND the exact bytes we PUT to S3. The cropper's own fileSize is
    // best-effort and can come back 0 on iOS WebKit, and the backend presign hard-
    // rejects fileSize <= 0 (silent 400) — so measure the blob, don't trust it.
    let blob: Blob | undefined;
    let fileSize = asset.fileSize || 0;
    try {
        blob = await (await fetch(asset.uri)).blob();
        if (blob.size > 0) fileSize = blob.size;
    } catch {
        blob = undefined; // uploadToS3 will fall back to its own fetch
    }

    if (!fileSize) {
        return { success: false, error: "Couldn't read the selected image (it looked empty). Please choose the photo again." };
    }

    try {
        // Step 1: Get presigned URL
        // NOTE: fileName is intentionally NOT sent - backend generates keys using UUID
        const requestPayload = {
            entityType,
            entityId,
            purpose,
            mimeType,
            fileSize,
        };
        console.log('[Upload] Presign request payload:', JSON.stringify(requestPayload, null, 2));

        const presignResponse = await mediaService.requestPresignedUrl(requestPayload);

        if (!presignResponse.success) {
            return { success: false, error: presignResponse.message };
        }

        // Step 2: Upload to S3 (reuse the blob we already read above)
        const uploadResult = await uploadToS3({
            uri: asset.uri,
            blob,
            uploadUrl: presignResponse.data.uploadUrl,
            contentType: mimeType,
            onProgress,
        });

        if (!uploadResult.success) {
            return { success: false, error: uploadResult.error };
        }

        // Step 3: Return file URL for entity storage
        return {
            success: true,
            url: presignResponse.data.fileUrl,
        };
    } catch (error) {
        return {
            success: false,
            error: error instanceof Error ? error.message : 'Upload failed',
        };
    }
}

// ─────────────────────────────────────────────────────────────
// RETRY WRAPPER
// ─────────────────────────────────────────────────────────────

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Upload with automatic retry on failure.
 * CRITICAL: Requests NEW presigned URL on each retry to avoid expiry issues.
 */
export async function uploadWithRetry(
    options: MediaUploadOptions,
    config: RetryConfig = { maxRetries: 3, backoffMs: 1000 }
): Promise<{ success: boolean; url?: string; error?: string }> {
    let lastError: string | undefined;

    for (let attempt = 0; attempt < config.maxRetries; attempt++) {
        // CRITICAL: Request NEW presigned URL on each retry
        const result = await uploadMediaFlow(options);

        if (result.success) {
            return result;
        }

        lastError = result.error;

        // Check if error is retryable
        const isRetryable =
            result.error?.includes('403') ||
            result.error?.includes('expired') ||
            result.error?.includes('Network error') ||
            result.error?.includes('status 5');

        if (!isRetryable) {
            // Non-retryable error
            break;
        }

        // Wait before next attempt with exponential backoff
        if (attempt < config.maxRetries - 1) {
            await sleep(config.backoffMs * Math.pow(2, attempt));
        }
    }

    return { success: false, error: lastError };
}

// ─────────────────────────────────────────────────────────────
// VALIDATION HELPERS
// ─────────────────────────────────────────────────────────────

const MAX_IMAGE_SIZE_MB = 10;
const MAX_VIDEO_SIZE_MB = 100;

const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'];
const ALLOWED_VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'];

export interface ValidationResult {
    valid: boolean;
    error?: string;
}

/**
 * Validate file before upload to avoid wasted bandwidth.
 */
export function validateMediaFile(
    asset: ImagePickerAsset,
    isVideo: boolean = false
): ValidationResult {
    const fileType = asset.mimeType || '';
    const fileSizeMB = (asset.fileSize || 0) / (1024 * 1024);

    // Check file type
    const allowedTypes = isVideo ? ALLOWED_VIDEO_TYPES : ALLOWED_IMAGE_TYPES;
    if (!allowedTypes.some((t) => fileType.startsWith(t.split('/')[0]))) {
        return {
            valid: false,
            error: `Invalid file type. Allowed: ${allowedTypes.join(', ')}`,
        };
    }

    // Check file size
    const maxSize = isVideo ? MAX_VIDEO_SIZE_MB : MAX_IMAGE_SIZE_MB;
    if (fileSizeMB > maxSize) {
        return {
            valid: false,
            error: `File too large. Maximum size: ${maxSize}MB, your file: ${fileSizeMB.toFixed(1)}MB`,
        };
    }

    return { valid: true };
}

/**
 * Check if file is large enough to warrant a warning.
 */
export function isLargeFile(asset: ImagePickerAsset): boolean {
    const fileSizeMB = (asset.fileSize || 0) / (1024 * 1024);
    return fileSizeMB > 50;
}

// ─────────────────────────────────────────────────────────────
// VIDEO UPLOAD FLOW (Mux direct upload)
// ─────────────────────────────────────────────────────────────

/**
 * Complete video upload flow: presign via media-service → PUT direct to Mux.
 * CRITICAL: This function NEVER sends video bytes to backend APIs.
 *           Only direct-to-Mux PUT requests via the Mux-issued upload URL.
 */
export async function uploadVideoFlow(options: {
    asset: ImagePickerAsset;
    entityType: 'event' | 'user';
    entityId: string;
    purpose: 'gallery' | 'portfolio';
    onProgress?: (p: number) => void;
}): Promise<{ success: boolean; uploadId?: string; error?: string }> {
    const { asset, entityType, entityId, purpose, onProgress } = options;
    try {
        const presign = await mediaService.requestVideoUpload({ entityType, entityId, purpose });
        if (!presign.success) return { success: false, error: presign.message };

        const fileRes = await fetch(asset.uri);
        const blob = await fileRes.blob();

        await new Promise<void>((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open('PUT', presign.data.uploadUrl);
            xhr.setRequestHeader('Content-Type', asset.mimeType || 'video/mp4');
            if (onProgress) {
                xhr.upload.onprogress = (e) => {
                    if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
                };
            }
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) resolve();
                else reject(new Error(`Upload failed (${xhr.status})`));
            };
            xhr.onerror = () => reject(new Error('Network error during video upload'));
            xhr.send(blob);
        });

        if (onProgress) onProgress(100);
        return { success: true, uploadId: presign.data.uploadId };
    } catch (e) {
        return { success: false, error: e instanceof Error ? e.message : 'Upload failed' };
    }
}
