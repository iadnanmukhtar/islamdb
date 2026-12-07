import { readerApiPath } from "../../shared/reader-api-path";
import { accountHeaders, auth } from "../../shared/data";

export async function uploadCommunityImage(file: File): Promise<string> {
  const account = auth();
  if (!account) throw Error("Sign in to upload an image.");
  if (file.size > 5 * 1024 * 1024) throw Error("Choose an image up to 5 MB.");
  if (file.type && !/^image\/(?:png|jpeg|gif|webp)$/i.test(file.type)) throw Error("Choose a PNG, JPEG, GIF, or WebP image.");
  const response = await fetch(readerApiPath("/community/media"), {
    method: "POST",
    headers: { ...accountHeaders(account), "Content-Type": file.type },
    body: file,
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || "Upload failed.");
  return data.url;
}
