import { ReviewSessionTimeline } from "../../src/components/ReviewSessionTimeline";
import { createReviewReadingMemoryStore } from "../../src/archive/reviewReadingMemory";
import {
  createNativeEventRepository,
  FIXTURE_SESSION,
} from "./nativeEventRepository";
import type { ArchiveRepositoryContract } from "../../src/archive/archiveTypes";
import { PageErrorBoundary } from "../../src/components/PageErrorBoundary";
import { StartupStatus } from "../../src/components/StartupStatus";
import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { EventList } from "../../src/components/EventList";
import { createFixtureEvent } from "./nativeEventRepository";
import { createFeedScrollSession } from "../../src/events/feedScroll";
import { DEFAULT_EVENT_STYLE_SETTINGS } from "../../src/eventStyleSettings";
function Fault({ failed }: { failed: boolean }) {
  if (failed) throw new Error("page recovery fixture");
  return null;
}
function ReviewProbe() {
  const [active, setActive] = useState(true);
  const [db] = useState(() => createNativeEventRepository());
  const [memory] = useState(createReviewReadingMemoryStore);
  const [refresh, setRefresh] = useState(0);
  return (
    <>
      <button onClick={() => setActive((v) => !v)}>切换回看</button>
      <button
        onClick={() => {
          db.append(10);
          setRefresh((v) => v + 1);
        }}
      >
        追加回看事件
      </button>
      <div
        id="review-recovery"
        hidden={!active}
        style={{
          height: 420,
          width: 760,
          display: active ? "flex" : "none",
          flexDirection: "column",
        }}
      >
        <ReviewSessionTimeline
          active={active}
          repository={db.repository as ArchiveRepositoryContract}
          readingMemory={memory}
          sessionId={FIXTURE_SESSION}
          session={db.sessions[1]}
          filters={{}}
          refreshKey={refresh}
          onSpeakEvent={() => {}}
          onToggleFavorite={() => {}}
        />
      </div>
    </>
  );
}
function Fixture() {
  const [review, setReview] = useState(false);
  const [fault, setFault] = useState(false);
  const [active, setActive] = useState(true);
  const [events, setEvents] = useState(() =>
    Array.from({ length: 720 }, (_, i) => createFixtureEvent(i)),
  );
  const [session] = useState(() => createFeedScrollSession(720));
  const indices = useMemo(() => events.map((_, i) => i), [events]);
  return (
    <>
      <nav>
        <button onClick={() => setReview(true)}>检查回看</button>
        <button onClick={() => setFault(true)}>触发页面异常</button>
        <button onClick={() => setFault(false)}>修正输入</button>
        <button onClick={() => setActive((v) => !v)}>切换页面</button>
        <button
          onClick={() =>
            setEvents((v) => [
              ...v,
              ...Array.from({ length: 10 }, (_, i) =>
                createFixtureEvent(v.length + i),
              ),
            ])
          }
        >
          追加事件
        </button>
      </nav>
      <PageErrorBoundary page="scene">
        <Fault failed={fault} />
        <section hidden={!active} style={{ height: 420, width: 760 }}>
          <EventList
            active={active}
            events={events}
            visibleIndices={indices}
            viewKey="recovery"
            feedKey="recovery"
            feedSession={session}
            liveLayout
            eventStyleSettings={DEFAULT_EVENT_STYLE_SETTINGS}
          />
        </section>
      </PageErrorBoundary>
      <div data-startup-fixture>
        <StartupStatus failed />
      </div>
      <output>{events.length}</output>
      {review && <ReviewProbe />}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<Fixture />);
