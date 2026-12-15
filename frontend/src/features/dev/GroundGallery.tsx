// Dev-only page at /__ground: every phase 4 component in every state, for the Playwright and axe check in the three light modes (BUILD_SPEC.md phase 4).
// Not routed in a production build (see Root.tsx). The wording below is sample text taken from concept A, not product copy.
import { Suspense, lazy, useState, type ReactNode } from 'react';
import { BearingArrow, BearingCard, KindMark } from '../field/Bearing';
import { Patterns } from '../../ui/ground/Patterns';
import { LevelBadge, Swatch, type SwatchKind } from '../../ui/ground/Level';
import { Act, Acts, Advisory, Block, Btn, Counts, Head, Lim, Note, Reading, RecordBtn, Toggle } from '../../ui/ground/Reading';
import { Row, Rows } from '../../ui/ground/Rows';
import { Banner, BannerButton } from '../../ui/ground/Banner';
import { Sheet } from '../../ui/ground/Sheet';
import { Skeleton } from '../../ui/ground/Skeleton';
import { StateCard, StateReading } from '../../ui/ground/StateCard';
import { Toast, toast } from '../../ui/ground/Toast';
import { legKm } from '../map/section';

const GroundSection = lazy(() => import('../map/GroundSection'));

const SWATCHES: SwatchKind[] = ['none', 'moderate', 'high', 'extreme', 'band3', 'band2', 'band1', 'burned', 'look'];
const PATH: Array<[number, number]> = [[81.9, 20.38], [83.2, 20.38]];
const TOTAL = legKm(PATH[0], PATH[1]);
const skinAt = (p: { km: number }) => (p.km < TOTAL * 0.3 ? { fill: 'sp-none', h: 6 } : p.km < TOTAL * 0.6 ? { fill: 'sp-high', h: 7 } : p.km < TOTAL * 0.8 ? { fill: 'sp-extreme', h: 7 } : null);
const MARKS = [{ type: 'end', km: 0, label: 'X' }, { type: 'flag', km: TOTAL * 0.45, lift: 3 }, { type: 'det', km: TOTAL * 0.7, label: 'Heat, not confirmed' }, { type: 'end', km: TOTAL, label: 'X′' }] as const;

const Col = ({ name, children }: { name: string; children: ReactNode }) => (
  <figure data-testid={name} style={{ margin: 0 }}>
    <figcaption style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-ink3)', padding: '0 0 6px' }}>{name}</figcaption>
    <div style={{ width: 392, background: 'var(--c-panel)', borderLeft: '1px solid var(--c-line)', borderBottom: '1px solid var(--c-line)' }}>{children}</div>
  </figure>
);
const Frame = ({ name, height, children }: { name: string; height: number; children: ReactNode }) => (
  <figure data-testid={name} style={{ margin: 0 }}>
    <figcaption style={{ fontSize: 12, fontWeight: 700, color: 'var(--c-ink3)', padding: '0 0 6px' }}>{name}</figcaption>
    <div style={{ position: 'relative', height, width: 'min(100%, 760px)', background: 'var(--c-raise)', border: '1px solid var(--c-line)' }}>{children}</div>
  </figure>
);
const H2 = ({ children }: { children: ReactNode }) => <h2 style={{ margin: '28px 0 10px', fontSize: 15, fontWeight: 700 }}>{children}</h2>;

export function GroundGallery() {
  const [pressed, setPressed] = useState(false);
  const [offline, setOffline] = useState(false);
  return (
    <div className="tw-root nav-rail bot-strip" style={{ position: 'static', overflow: 'visible', minHeight: '100vh' }}>
      <Patterns />
      <main id="stage" tabIndex={-1} style={{ padding: '18px 24px 80px' }}>
        <h1 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Reading kit and states (sample text from concept A)</h1>

        <H2>Level swatches and badges</H2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 18, alignItems: 'center' }} data-testid="swatches">
          {SWATCHES.map(k => <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}><Swatch kind={k} />{k}</span>)}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 28, margin: '10px 0' }} data-testid="badges">
          {(['extreme', 'high', 'moderate', 'none'] as const).map(l => <LevelBadge key={l} level={l} />)}
        </div>

        <H2>Reading, each state (392 px, as on the desk)</H2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
          <Col name="loading"><Reading><Skeleton label="Loading the forecast" /></Reading></Col>
          <Col name="empty"><Reading><StateReading eye="Tomorrow · Wednesday, 5 March" title="Not issued yet" peek="Issued daily at 17:30 IST" lim="Today's forecast is still on the Today tab.">Tomorrow's forecast is issued at 17:30 IST. Nothing is shown in its place: an older forecast would read as tomorrow's.</StateReading></Reading></Col>
          <Col name="error"><Reading><StateReading eye="Today · Tuesday, 4 March" title="Forecast not loaded" peek="No older forecast is shown in its place" actions={<><Btn pri onClick={() => toast('Trying again…')}>Try again</Btn><Btn onClick={() => toast('Not drawn in this gallery')}>Status page</Btn></>}>The server did not answer. No older forecast is shown in its place. Satellite detections and stations are separate and still work.</StateReading></Reading></Col>
          <Col name="area">
            <Reading>
              <Head back={{ label: 'All areas', onClick: () => toast('Back to all areas') }} eye="Odisha · today, Tue, 4 Mar" title="Kendu" peek="Extreme · 3 places to look"><LevelBadge level="extreme" /></Head>
              <Block label="What to do"><Act>Keep a crew and a vehicle ready in the area all day.</Act></Block>
              <Block label="What it means"><p>A fire detection in this area is <b>about 7 in 10</b>. About 3 new fires expected; about 3 times the usual for this week.</p><Lim>It does not say where inside the area, how big or how long.</Lim></Block>
              <Block label="Areas by level"><Counts caption="Areas by level" rows={[{ n: 4, label: 'Extreme', note: '60 % or more', share: 0.4 }, { n: 9, label: 'High', note: '30 % or more', share: 0.9 }, { n: 12, label: 'Moderate', note: '10 % or more', share: 1 }]} /></Block>
              <Block label="Places to look">
                <Rows label="Places to look">
                  <Row mark={<Swatch kind="extreme" />} name="Kendumundi" sub="village" strong="Extreme" right="about 7 in 10" current />
                  <Row mark={<Swatch kind="high" />} name="Bhaliapada" sub="forest range" strong="High" right="about 4 in 10" />
                  <Row mark={<Swatch kind="moderate" />} name="Sarisapali" sub="less reliable" strong="Moderate" right="about 2 in 10" />
                </Rows>
              </Block>
              <Block label="Show"><Toggle label="Show burned area" pressed={pressed} onChange={setPressed} /><Acts><RecordBtn pri idle="Record a check" done="Recorded. Your name and time are kept" /><RecordBtn idle="Record offline" done="Kept on this phone, sends when online" /></Acts></Block>
              <Block><Note>Shown to the control room only. A range officer's phone never shows spread outlines.</Note></Block>
              <Advisory>Advisory forecast. Confirm with field observations.</Advisory>
            </Reading>
          </Col>
          <Col name="around">
            <Reading>
              <Head eye="Place to look, forecast of 4 Mar" title="Bhaliapada" peek="2.0 km W · 270° · climb 424 m"><BearingCard km={2.04} deg={249} climb={{ up: 424, down: 48 }} /></Head>
              <Block label="Around you, nearest first">
                <Rows label="Around you, nearest first">
                  <Row mark={<KindMark kind="look" />} name="Bhaliapada" sub="place to look" strong="2.0 km" right={<>W <BearingArrow deg={270} size={16} /></>} current />
                  <Row mark={<KindMark kind="det" />} name="Heat near Sarisapali" sub="satellite heat, not confirmed" strong="3.4 km" right={<>NE <BearingArrow deg={40} size={16} /></>} />
                  <Row mark={<KindMark kind="stn" />} name="Lookout 2" sub="station, illustrative" strong="7 km" right={<>S <BearingArrow deg={180} size={16} /></>} />
                  <Row mark={<KindMark kind="you" />} name="Kendu square" sub="place to look" strong="You are in it" />
                </Rows>
              </Block>
              <Advisory>Position from this phone, taken when you tap Locate. Spread outlines are never shown here.</Advisory>
            </Reading>
          </Col>
          <Col name="statecard"><StateCard title="Nothing to show" action={<><Btn pri>Try again</Btn><Btn>Status page</Btn></>}>No stations have reported. When one does, it will appear here.</StateCard></Col>
        </div>

        <H2>Banners (over the stage)</H2>
        <div style={{ display: 'grid', gap: 14 }}>
          <Frame name="banner-offline" height={48}><Banner kind="offline"><b>Offline.</b> Showing the forecast saved at 17:42 on 18 Feb. 2 observations wait on this phone and send when a signal returns.</Banner></Frame>
          <Frame name="banner-error" height={48}><Banner kind="error" action={<BannerButton onClick={() => setOffline(!offline)}>Try again</BannerButton>}><b>Today's forecast could not be loaded.</b> No older forecast is shown in its place.</Banner></Frame>
          <Frame name="banner-example" height={48}><Banner kind="example" action={<BannerButton>Back to today</BannerButton>}><b>Past example, 4 March 2025.</b> Archived, not today's forecast.</Banner></Frame>
        </div>

        <H2>Toast</H2>
        <Frame name="toast" height={90}><Toast /><div style={{ padding: 12 }}><button type="button" className="tbtn" onClick={() => toast('Trying again…')}>Show a toast</button></div></Frame>

        <H2>Ground section (strip under the map)</H2>
        <div data-testid="ground-section" style={{ width: 'min(100%, 900px)', border: '1px solid var(--c-line)' }}>
          <Suspense fallback={<p className="vh">Loading the section</p>}>
            <GroundSection path={PATH} title="X–X′, west to east across the region" skinAt={skinAt} marks={[...MARKS]} />
          </Suspense>
        </div>

        <H2>Phone sheet (fixed to the bottom of a phone screen)</H2>
        <p style={{ fontSize: 12.5 }}>On a desk the sheet is just the reading's frame; its handle shows on a phone only.</p>
        <Sheet section={<Suspense fallback={null}><GroundSection path={PATH} title="X–X′" skinAt={skinAt} marks={[...MARKS]} samples={120} /></Suspense>}>
          <Reading><Head eye="Odisha · today" title="Kendu" peek="Extreme · 3 places to look"><LevelBadge level="extreme" /></Head><Block label="What to do"><Act>Keep a crew and a vehicle ready in the area all day.</Act></Block></Reading>
        </Sheet>
      </main>
    </div>
  );
}
