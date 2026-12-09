import { assertEquals } from 'https://deno.land/std@0.224.0/assert/mod.ts';
import { eventPageExtras, siteDefaults } from './detailPage.ts';
import { anchorLinks } from './extract.ts';

const listing = `<head><meta property="og:image" content="https://v.pt/og.jpg"><meta name="description" content="Uma casa com programação regular para todos e muito mais aqui."></head>
<body><p>Rua do Grilo, 119 Beato Innovation District, Lisboa, Portugal — site-wide address line here</p>
<a href=https://v.pt/evento/dinis-mota/ class=card__link><h2> Dinis Mota</h2></a></body>`;

Deno.test('bare (unquoted) hrefs give text-read events their own page', () => {
  assertEquals(anchorLinks(listing, 'https://v.pt/')[0]?.url, 'https://v.pt/evento/dinis-mota/');
});

Deno.test('site default picture and text are ignored; event body picture and first paragraph are used', () => {
  const page = `<head><meta property="og:image" content="https://v.pt/og.jpg"><meta name="description" content="Uma casa com programação regular para todos e muito mais aqui."></head>
<body><img src="https://v.pt/logo.svg"><img src="https://v.pt/wp-content/uploads/2026/10/Dinis-Mota.jpeg">
<p>Cantor, compositor, multi-instrumentista e produtor, Dinis Mota é um artista singular, que tem vindo a destacar-se.</p>
<p>Rua do Grilo, 119 Beato Innovation District, Lisboa, Portugal — site-wide address line here</p></body>`;
  const x = eventPageExtras(page, 'https://v.pt/evento/dinis-mota/', siteDefaults(listing));
  assertEquals(x.image, 'https://v.pt/wp-content/uploads/2026/10/Dinis-Mota.jpeg');
  assertEquals(x.description?.startsWith('Cantor, compositor'), true);
});

Deno.test("the event page's own og:image is used", () => {
  const page = `<head><meta property="og:image"       content="https://a.pt/content/uploads/x.webp"></head><body><p>short</p></body>`;
  const x = eventPageExtras(page, 'https://a.pt/e/', siteDefaults(listing));
  assertEquals(x.image, 'https://a.pt/content/uploads/x.webp');
  assertEquals(x.description, null);
});
