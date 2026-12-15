// Loading in the reading: three blocks of grey bars and a hidden sentence (BUILD_SPEC.md 2.12, concept A L949). No spinner, no level paint while loading.
export function Skeleton({ label = 'Loading' }: { label?: string }) {
  return (
    <div aria-busy="true">
      <section className="blk head"><div className="skel h" /><div className="skel w8" /></section>
      <section className="blk"><div className="skel w6" /><div className="skel" /><div className="skel w8" /></section>
      <section className="blk"><div className="skel" /><div className="skel" /><div className="skel w6" /></section>
      <p className="vh" role="status">{label}</p>
    </div>
  );
}
