import { publicMetadata } from "@/lib/seo";
import ArticlesIndex from "@/features/articles/ArticlesIndex";
import { metadata as articleMetadata } from "@/features/articles/ArticlesIndex";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return {
    ...articleMetadata,
    ...publicMetadata("/blog", "Articles & Knowledge Center", "Explore published astrology articles from Astro Soul Path."),
    ...(params.q || params.offset
      ? { robots: { index: false, follow: true } }
      : {}),
  };
}
export default ArticlesIndex;
