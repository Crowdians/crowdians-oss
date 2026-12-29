import { photoCrop } from "./photo-crop";

export const photoTypes = ["image/png", "image/jpeg", "image/webp"];

export const photoErrors = {
  size: "5MB 이하의 이미지를 선택해 주세요.",
  format: "PNG, JPG, WebP 형식만 지원해요.",
  decode: "이미지를 불러올 수 없어요. 다른 사진을 선택해 주세요.",
  processing: "이미지를 처리하지 못했어요. 다시 시도해 주세요.",
} as const;

export function validatePhoto(file: Pick<File, "size" | "type">) {
  if (file.size > 5 * 1024 * 1024) return photoErrors.size;
  if (!photoTypes.includes(file.type)) return photoErrors.format;
  return null;
}

// 미리보기와 실제 업로드에 같은 PNG를 사용한다.
export async function preparePhoto(file: File) {
  const error = validatePhoto(file);
  if (error) return { error };

  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
    } catch {
      return { error: photoErrors.decode };
    }
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 512;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { error: photoErrors.processing };
    const { x, y, size } = photoCrop(image.naturalWidth, image.naturalHeight);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(image, x, y, size, size, 0, 0, 512, 512);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) return { error: photoErrors.processing };
    return { photo: new File([blob], "profile.png", { type: "image/png" }) };
  } finally {
    URL.revokeObjectURL(url);
  }
}
