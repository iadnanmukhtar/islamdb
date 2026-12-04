const drivePrefix = "https://drive.google.com/file/d/";
export const inlineImage = /^image\/(?:png|jpeg|gif|webp|avif|bmp)$/i;
export const mediaLimit = 20 * 1024 * 1024;

export function mediaUrl(id: string) {
  return drivePrefix + id + "/view#notebook-attachment";
}
export function mediaId(url: string) {
  return /^https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/view#notebook-attachment$/.exec(url)?.[1];
}
export function mediaIds(markdown: string) {
  return new Set(Array.from(markdown.matchAll(/https:\/\/drive\.google\.com\/file\/d\/([\w-]+)\/view\b/g), match => match[1]));
}
export function imageDimensions(label: string) {
  const match = /\|(\d+(?:\.\d+)?(?:px|%)?)(?:x(\d+(?:\.\d+)?(?:px|%)?))?$/i.exec(label);
  const unit = (value: string) => /[\d]$/.test(value) ? value + "px" : value.toLowerCase();
  return match ? {alt: label.slice(0, match.index), width: unit(match[1]), height: match[2] && unit(match[2])} : {alt: label};
}
