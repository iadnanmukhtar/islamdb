import frontMatter from "front-matter";
import type { FrontMatterResult } from "front-matter";

export const parseFrontMatter = frontMatter as unknown as <T>(text: string) => FrontMatterResult<T>;
