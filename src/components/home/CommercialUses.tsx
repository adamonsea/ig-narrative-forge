import { useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { ArrowLeft, ArrowRight, BookOpen, Handshake, Radar } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { motion as motionTokens, spring } from '@/lib/motion';

const uses = [
  { audience: 'For agencies', title: 'Your next client retainer.', body: 'A news channel in your client’s voice. A current site, feed and newsletter. Your editors in control.', Icon: Handshake },
  { audience: 'For niche publishers', title: 'A home for your niche.', body: 'Specialist news, your reporting and your archive in one place. A reason to return. A community to grow.', Icon: BookOpen },
  { audience: 'For internal teams', title: 'Keep your sector in sight.', body: 'Industry news, leading voices and policy changes in one desk. Choose what deserves your team’s attention.', Icon: Radar },
];

const examples = [
  ['What’s on guides', 'Events and relevant news, ready for readers to explore.'],
  ['Member briefings', 'Sector news, opportunities and commentary for your association.'],
  ['Conference companions', 'Speaker stories and industry news around your event.'],
  ['Client press desks', 'Your client’s announcements alongside coverage of their sector.'],
  ['Local publications', 'Town news, community voices and your own reporting in one place.'],
];

export function CommercialUses() {
  const [viewport, api] = useEmblaCarousel({ align: 'start', containScroll: 'trimSnaps', breakpoints: { '(min-width: 768px)': { active: false } } });
  const [selected, setSelected] = useState(0);
  const reducedMotion = useReducedMotion();
  useEffect(() => {
    if (!api) return;
    const select = () => setSelected(api.selectedScrollSnap());
    select();
    api.on('select', select).on('reInit', select);
    return () => { api.off('select', select).off('reInit', select); };
  }, [api]);

  return (
    <section aria-labelledby="commercial-uses-heading" className="mx-auto max-w-7xl py-12 md:py-28">
      <p className="mb-4 text-lg text-shop-mint">For agencies and publishers</p>
      <h2 id="commercial-uses-heading" className="max-w-4xl font-display text-[clamp(2.25rem,6vw,5.5rem)] leading-[1.05] tracking-tight text-shop-paper">
        One desk. <span className="italic">Three ways to use it.</span>
      </h2>
      <div className="mt-8 md:mt-16" role="region" aria-label="Ways to use Curatr" aria-roledescription="carousel"
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') { event.preventDefault(); api?.scrollNext(); }
          if (event.key === 'ArrowLeft') { event.preventDefault(); api?.scrollPrev(); }
        }}>
        <div ref={viewport} className="overflow-hidden">
          <div className="flex gap-4 md:grid md:grid-cols-3 md:gap-6">
            {uses.map(({ audience, title, body, Icon }, index) => (
              <motion.article key={audience} className="home-use-card group min-w-0 flex-[0_0_92%] rounded-3xl border border-shop-paper/15 bg-linear-to-br from-shop-violet/15 to-shop-paper/5 p-8 text-shop-paper md:p-10"
                role="group" aria-roledescription="slide" aria-label={`${index + 1} of 3: ${audience}`} tabIndex={0}
                initial="rest" whileHover="engaged" whileFocus="engaged">
                <div className="flex items-center justify-between gap-4">
                  <p className="text-base text-shop-mint">{audience}</p>
                  <span aria-hidden="true" className="text-base text-shop-paper/50">0{index + 1}</span>
                </div>
                <motion.div className="home-use-icon my-8 flex h-32 w-32 items-center justify-center rounded-full border border-shop-mint/20 bg-shop-mint/5 text-shop-mint"
                  variants={{ rest: { y: 0 }, engaged: { y: reducedMotion ? 0 : -motionTokens.rise } }} transition={spring.glide}>
                  <Icon size={64} strokeWidth={1.25} aria-hidden="true" />
                </motion.div>
                <h3 className="font-display text-4xl leading-[1.1] tracking-tight">{title}</h3>
                <p className="mt-5 text-xl leading-relaxed text-shop-paper/80 [text-wrap:pretty]">{body}</p>
              </motion.article>
            ))}
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between md:hidden">
          <div className="flex gap-1" aria-label="Choose a use case">
            {uses.map(({ audience }, index) => (
              <button key={audience} type="button" aria-label={`Show ${audience}`} aria-pressed={selected === index}
                onClick={() => api?.scrollTo(index)} className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-mint">
                <span aria-hidden="true" className={`h-2 rounded-full ${selected === index ? 'w-6 bg-shop-mint' : 'w-2 bg-shop-paper/40'}`} />
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" aria-label="Previous use case" disabled={selected === 0} onClick={() => api?.scrollPrev()}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-shop-paper/20 text-shop-paper disabled:opacity-25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-mint"><ArrowLeft size={20} aria-hidden="true" /></button>
            <button type="button" aria-label="Next use case" disabled={selected === uses.length - 1} onClick={() => api?.scrollNext()}
              className="flex h-11 w-11 items-center justify-center rounded-full border border-shop-paper/20 text-shop-paper disabled:opacity-25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-mint"><ArrowRight size={20} aria-hidden="true" /></button>
          </div>
        </div>
      </div>
      <details className="mt-8 border-t border-shop-paper/15 pt-6 md:mt-12">
        <summary className="min-h-11 cursor-pointer font-display text-2xl text-shop-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-mint">Five more ways to put it to work</summary>
        <dl className="mt-6 grid gap-5">
          {examples.map(([title, description]) => (
            <div key={title} className="grid gap-1 md:grid-cols-[240px_1fr] md:gap-8">
              <dt className="text-lg font-medium text-shop-paper">{title}</dt>
              <dd className="text-lg leading-relaxed text-shop-paper/75">{description}</dd>
            </div>
          ))}
        </dl>
      </details>
    </section>
  );
}