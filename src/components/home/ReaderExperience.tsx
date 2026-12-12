import { useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import { IllustratedScene, PlayModeScene, QuizScene } from './HomeScenes';

const scenes = [
  { title: 'Illustrated', Scene: IllustratedScene },
  { title: 'Play Mode', Scene: PlayModeScene },
  { title: 'Quizzes', Scene: QuizScene },
];

/** Manual mobile rail; desktop shows all three. Scene playback stays scene-owned. */
export function ReaderExperience() {
  const [viewport, api] = useEmblaCarousel({ align: 'center', containScroll: 'trimSnaps', breakpoints: { '(min-width: 768px)': { active: false } } });
  const [selected, setSelected] = useState(0);
  useEffect(() => {
    if (!api) return;
    const select = () => setSelected(api.selectedScrollSnap());
    select();
    api.on('select', select).on('reInit', select);
    return () => { api.off('select', select).off('reInit', select); };
  }, [api]);

  return (
    <div className="home-reader-rail" role="region" aria-label="Ways to read" aria-roledescription="carousel">
      <div ref={viewport} className="overflow-hidden">
        <div className="flex items-start md:grid md:grid-cols-3 md:gap-8">
          {scenes.map(({ title, Scene }) => (
            <figure key={title} className="min-w-0 flex-[0_0_100%] text-center" role="group" aria-label={title}>
              <div className="home-reader-scene"><div><Scene /></div></div>
              <figcaption className="mt-2 font-display text-2xl italic text-shop-paper md:text-3xl">{title}</figcaption>
            </figure>
          ))}
        </div>
      </div>
      <div className="mt-4 flex justify-center gap-1 md:hidden" aria-label="Choose a reading style">
        {scenes.map(({ title }, index) => (
          <button key={title} type="button" aria-label={`Show ${title}`} aria-pressed={selected === index}
            onClick={() => api?.scrollTo(index)}
            className="flex h-11 w-11 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-shop-mint">
            <span aria-hidden="true" className={`h-2 rounded-full ${selected === index ? 'w-6 bg-shop-mint' : 'w-2 bg-shop-paper/40'}`} />
          </button>
        ))}
      </div>
    </div>
  );
}