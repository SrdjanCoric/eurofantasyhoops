import NewsStrip from "@/components/NewsStrip";
import { imageSrc } from "@/lib/images";
import { newsLookups, recentItems } from "@/lib/news-strip";
import { readSiteData } from "@/lib/site-data";

/** The dashboard's "Latest news" strip, built from news.json with the items of the 48 hours before the build. Runs at build time only. */
export default function LatestNews() {
  const data = readSiteData();
  const builtAt = Date.now();
  const feed = { generated_at: data.news.generated_at, items: recentItems(data.news.items, builtAt) };
  return <NewsStrip feed={feed} builtAt={builtAt} lookups={newsLookups(data, (file) => imageSrc(file))} />;
}
