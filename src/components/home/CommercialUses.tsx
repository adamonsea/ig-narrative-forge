const uses = [
  { audience: 'For agencies', title: 'Your next client retainer.', body: 'Run a news channel in your client’s voice. Keep their site current with a feed, widget and newsletter, with your editors in control.' },
  { audience: 'For niche publishers', title: 'A home for your niche.', body: 'Bring specialist news, your own reporting and your archive together. Give readers a reason to return and a newsletter to sign up for.' },
  { audience: 'For internal teams', title: 'Keep your sector in sight.', body: 'Follow industry news, leading voices and policy changes in one desk. Choose what deserves your team’s attention.' },
];

const examples = [
  ['What’s on guides', 'Events and relevant news, ready for readers to explore.'],
  ['Member briefings', 'Sector news, opportunities and commentary for your association.'],
  ['Conference companions', 'Speaker stories and industry news around your event.'],
  ['Client press desks', 'Your client’s announcements alongside coverage of their sector.'],
  ['Local publications', 'Town news, community voices and your own reporting in one place.'],
];

export function CommercialUses() {
  return (
    <section aria-labelledby="commercial-uses-heading" className="mx-auto max-w-7xl py-12 md:py-28">
      <p className="mb-4 text-lg text-shop-mint">For agencies and publishers</p>
      <h2 id="commercial-uses-heading" className="max-w-4xl font-display text-[clamp(2.75rem,6vw,5.5rem)] leading-[1.05] tracking-tight text-shop-paper">
        One desk. <span className="italic">Three ways to use it.</span>
      </h2>
      <div className="mt-10 grid gap-10 md:mt-16 md:grid-cols-3 md:gap-12">
        {uses.map((use) => (
          <article key={use.audience}>
            <p className="text-base text-shop-mint">{use.audience}</p>
            <h3 className="mt-3 font-display text-3xl leading-tight text-shop-paper md:text-4xl">{use.title}</h3>
            <p className="mt-4 text-xl leading-relaxed text-shop-paper/80 [text-wrap:pretty]">{use.body}</p>
          </article>
        ))}
      </div>
      <div className="mt-12 border-t border-shop-paper/15 pt-8 md:mt-16 md:pt-10">
        <h3 className="mb-6 font-display text-2xl text-shop-paper">More ways to put it to work</h3>
        <dl className="grid gap-5">
          {examples.map(([title, description]) => (
            <div key={title} className="grid gap-1 md:grid-cols-[240px_1fr] md:gap-8">
              <dt className="text-lg font-medium text-shop-paper">{title}</dt>
              <dd className="text-lg leading-relaxed text-shop-paper/75">{description}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}