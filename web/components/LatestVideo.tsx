import ArrowText from "@/components/ArrowText";
import { PlayIcon, YouTubeIcon } from "@/components/icons";
import { imageSrc } from "@/lib/images";
import { videoLength } from "@/lib/latest-video";
import { readSiteData, type LatestVideo as Video } from "@/lib/site-data";
import { AS_WRITTEN, t } from "@/lib/text";

/**
 * The dashboard's Latest video card: the whole card links to the video on YouTube in a new tab. The
 * cover is served from this site. One markup for both layouts: site.css shows the big card (full-width
 * 16:9 cover, title under it, Watch at the foot) on desktop and the compact row (small cover on the
 * left, Watch in the top right) on phones.
 */
export function LatestVideoCard({ video, cover }: { video: Video; cover: string }) {
  const length = videoLength(video.length_seconds);
  const watch = <ArrowText text={t("video.watch")} />;
  return (
    <a
      className="card vidcard"
      href={video.url}
      target="_blank"
      rel="noopener"
      aria-label={t("video.label", { title: video.title })}
    >
      <div className="ch">
        <h2 className="ct">{t("video.latest")}</h2>
        <span className="vid-watch">{watch}</span>
      </div>
      <div className="vid-body">
        <span className="vid-cover">
          <img src={cover} alt="" loading="lazy" />
          <span className="vid-play">
            <PlayIcon />
          </span>
          <span className="vid-len">{length}</span>
        </span>
        <span className="vid-txt">
          <span className="vid-title" {...{ [AS_WRITTEN]: "" }}>
            {video.title}
          </span>
          <span className="vid-foot">
            <span className="vid-meta">
              <YouTubeIcon />
              {t("video.meta", { length })}
            </span>
            <span className="vid-watch">{watch}</span>
          </span>
        </span>
      </div>
    </a>
  );
}

/** The card from the site data; nothing when there is no video or its cover is not available. Runs at build time only. */
export default function LatestVideo() {
  const { video } = readSiteData().latestVideo;
  const cover = video && imageSrc(video.cover);
  return video && cover ? <LatestVideoCard video={video} cover={cover} /> : null;
}
