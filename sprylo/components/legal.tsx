export function Legal({ title, intro, sections }: { title: string; intro: string; sections: [string, string[]][] }) {
  return (
    <article className="mx-auto max-w-[760px] px-4 pt-12 sm:px-8">
      <h1 className="text-[clamp(34px,5vw,48px)] font-bold leading-tight tracking-[-0.04em]">{title}</h1>
      <p className="mt-2 text-sm text-muted">Last updated 29 December 2026</p>
      <p className="mt-6 text-lg leading-8 text-body">{intro}</p>
      {sections.map(([heading, paragraphs]) => (
        <section key={heading} className="mt-9">
          <h2 className="text-xl font-semibold tracking-tight">{heading}</h2>
          {paragraphs.map((p) => <p key={p} className="mt-3 leading-7 text-body">{p}</p>)}
        </section>
      ))}
    </article>
  );
}
