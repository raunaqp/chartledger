import { Card, Badge } from "@/components/ui/primitives";

/**
 * The recorded product demo, played inline.
 *
 * The MP4 lives once, in `demo/` in this repository. It is served through the
 * jsDelivr CDN, which mirrors that same path at a pinned commit — so the file
 * is not duplicated into `public/`. GitHub's own raw endpoint cannot be used here: it returns
 * `content-type: application/octet-stream` with `X-Content-Type-Options:
 * nosniff`, so browsers refuse to treat it as video.
 *
 * Native controls, `preload="metadata"` and a poster frame: the 13 MB file is
 * only fetched when someone presses play, and it never autoplays.
 */
// Pinned to the commit whose tree holds the CURRENT cut of the video, not the
// commit that first added one: d376811 introduced an earlier cut whose audio
// and caption still said "certified coder", which 5eba0db replaced. Pinning
// also upgrades jsDelivr's caching from 7 days to immutable/1 year.
//
// If the video is ever re-cut, bump this SHA to the new commit.
const VIDEO_COMMIT = "5eba0db58acbbdd74ab0e6c728a6fb3693b99aa1";
const VIDEO_SRC = `https://cdn.jsdelivr.net/gh/raunaqp/chartledger@${VIDEO_COMMIT}/demo/ChartLedger_Final_Demo.mp4`;

export function DemoVideo() {
  return (
    <section id="watch" aria-labelledby="demo-video-heading" className="scroll-mt-24">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="demo-video-heading"
            className="text-lg font-semibold tracking-tight text-navy-950"
          >
            Watch ChartLedger in action
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-navy-600">
            See how AI-assisted clinical chart intelligence, human quality review
            and Stripe-powered outcome-based billing work together.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="slate">2 min 24 s</Badge>
          <Badge tone="slate">1080p</Badge>
        </div>
      </div>

      <Card className="overflow-hidden p-0">
        <video
          className="block aspect-video w-full bg-navy-950"
          controls
          preload="metadata"
          playsInline
          poster="/demo-poster.jpg"
        >
          <source src={VIDEO_SRC} type="video/mp4" />
          Your browser cannot play embedded video.{" "}
          <a href={VIDEO_SRC}>Download the demo (MP4, 13 MB)</a>.
        </video>
        <p className="border-t border-navy-100 px-5 py-3 text-[12px] leading-relaxed text-navy-500">
          AI Chart Intake is shown in a <strong>controlled local environment</strong>{" "}
          and is disabled in production. Everything else in the video is the live
          deployment. AI suggestions are not clinically validated and require
          human review. Synthetic chart data only — no PHI.
        </p>
      </Card>
    </section>
  );
}
