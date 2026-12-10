import { motion } from 'framer-motion';
import { useUnit, type SceneProps } from '@/components/explainer/scenes';

const EASE = [0.22, 1, 0.36, 1] as const;

/** Abstract editorial artwork, not a source photograph or a reader-facing card. */
const Artwork = () => (
  <div className="relative h-[62%] overflow-hidden bg-shop-violet">
    <div className="absolute -left-[12%] top-[18%] h-[85%] w-[76%] -rotate-12 rounded-[40%] bg-shop-ink" />
    <div className="absolute -right-[12%] top-[38%] h-[80%] w-[76%] rotate-12 rounded-[40%] bg-shop-mint" />
    <div className="absolute right-[18%] top-[14%] h-[22%] w-[22%] rounded-full bg-shop-mint" />
  </div>
);

const Lines = () => (
  <div className="flex flex-1 flex-col gap-[calc(var(--u)*0.8)]">
    <div className="h-[calc(var(--u)*0.8)] w-full rounded-full bg-shop-mint/40" />
    <div className="h-[calc(var(--u)*0.8)] w-2/3 rounded-full bg-shop-mint/20" />
  </div>
);

/** Archive lifts, related items drift in, then everything settles as one package. */
export const BlendScene = ({ reduced }: SceneProps) => {
  const u = useUnit();
  const beat = (delay = 0) => ({ duration: reduced ? 0 : 3.6, delay: reduced ? 0 : delay, times: [0, 0.35, 0.7, 1], ease: EASE });
  const card = 'absolute left-1/2 top-1/2 w-[calc(var(--u)*38)] -ml-[calc(var(--u)*19)] overflow-hidden rounded-[calc(var(--u)*1.6)] border-[calc(var(--u)*0.2)]';
  return (
    <div className="absolute inset-0" style={{ ['--u' as string]: `${u}px` }}>
      <div className="absolute left-1/2 top-1/2">
        {[0, 1, 2].map((layer) => (
          <motion.div
            key={layer}
            className="absolute h-[calc(var(--u)*30)] w-[calc(var(--u)*38)] rounded-[calc(var(--u)*1.6)] border border-shop-violet/40 bg-shop-ink-deep"
            style={{ left: -19 * u, top: -10 * u + layer * u, rotate: (layer - 1) * 4 }}
            initial={false}
            animate={{ opacity: reduced ? 0 : [0.8, 0.8, 0, 0] }}
            transition={beat()}
          />
        ))}
      </div>
      <motion.div
        className="absolute left-1/2 top-1/2 -ml-[calc(var(--u)*21)] -mt-[calc(var(--u)*37)] h-[calc(var(--u)*76)] w-[calc(var(--u)*42)] rounded-[calc(var(--u)*2.4)] border border-shop-mint/30 bg-shop-mint/5"
        initial={{ opacity: reduced ? 1 : 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: reduced ? 0 : 0.6, delay: reduced ? 0 : 3.6, ease: EASE }}
      />
      <motion.div
        className={`${card} h-[calc(var(--u)*32)] border-shop-violet bg-shop-violet/20`}
        initial={false}
        animate={{ x: 0, y: reduced ? -35 * u : [-10 * u, -27 * u, -35 * u, -35 * u], rotate: reduced ? 0 : [-4, -4, 0, 0] }}
        transition={beat()}
      >
        <Artwork />
        <div className="space-y-[calc(var(--u)*1.4)] p-[calc(var(--u)*2)]">
          <span className="block font-sans text-[calc(var(--u)*1.7)] leading-tight text-shop-mint">From the archive</span>
          <Lines />
        </div>
      </motion.div>
      {[
        { kind: 'news', x: -25, y: -18, end: -1, rotate: -8 },
        { kind: 'voice', x: 25, y: -4, end: 12, rotate: 7 },
        { kind: 'event', x: -23, y: 18, end: 25, rotate: -5 },
      ].map(({ kind, x, y, end, rotate }, index) => (
        <motion.div
          key={kind}
          className={`${card} flex h-[calc(var(--u)*11)] items-center gap-[calc(var(--u)*2)] border-shop-mint/30 bg-shop-ink-deep p-[calc(var(--u)*2)]`}
          initial={false}
          animate={{ opacity: reduced ? 1 : [0, 1, 1, 1], x: reduced ? 0 : [x * u, x * u, 0, 0], y: reduced ? end * u : [y * u, y * u, end * u, end * u], rotate: reduced ? 0 : [rotate, rotate, 0, 0] }}
          transition={beat(0.65 + index * 0.3)}
        >
          {kind === 'news' && <div className="h-[calc(var(--u)*6)] w-[calc(var(--u)*7)] shrink-0 overflow-hidden rounded-[calc(var(--u)*0.6)]"><Artwork /></div>}
          {kind === 'voice' ? (
            <div className="flex w-full flex-col gap-[calc(var(--u)*1)]">
              <div className="border-l-[calc(var(--u)*0.3)] border-shop-violet pl-[calc(var(--u)*1.2)]"><Lines /></div>
              <div className="flex items-center gap-[calc(var(--u)*0.8)]"><div className="h-[calc(var(--u)*1.2)] w-[calc(var(--u)*1.2)] rounded-full bg-shop-violet" /><div className="h-[calc(var(--u)*0.6)] w-1/3 rounded-full bg-shop-mint/20" /></div>
            </div>
          ) : <>
            {kind === 'event' && <div className="flex h-[calc(var(--u)*6)] w-[calc(var(--u)*6)] shrink-0 flex-col overflow-hidden rounded-[calc(var(--u)*0.6)] border border-shop-mint/40"><div className="h-1/3 bg-shop-mint" /><div className="m-auto h-1/3 w-1/2 rounded-sm bg-shop-mint/30" /></div>}
            <Lines />
          </>}
        </motion.div>
      ))}
    </div>
  );
};