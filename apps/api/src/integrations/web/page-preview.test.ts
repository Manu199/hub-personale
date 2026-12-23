import { describe, expect, it } from 'vitest';
import { decodeEntities, parseMeta } from './page-preview';
import { isPrivateAddress } from './public-fetch';

describe('isPrivateAddress', () => {
  it('blocks loopback, private, link-local and other non-public ranges', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '172.31.255.255',
      '192.168.1.2',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '224.0.0.1',
      '::1',
      '::',
      'fe80::1',
      'fc00::1',
      'fd12:3456::1',
      '::ffff:192.168.1.1',
      // The same kind of address as a browser or `new URL()` writes it.
      '::ffff:7f00:1',
      '::ffff:c0a8:101',
      '::7f00:1',
      '64:ff9b::c0a8:101',
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it('lets public addresses through', () => {
    for (const address of [
      '93.184.215.14',
      '1.1.1.1',
      '172.32.0.1',
      '2606:4700::1111',
      '::ffff:1.1.1.1',
    ]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });
});

describe('parseMeta', () => {
  it('prefers Open Graph, then Twitter, then <title>', () => {
    const html = `<head>
      <title>  Titolo &egrave; vecchio </title>
      <meta name="twitter:title" content="Twitter">
      <meta content="Descrizione &amp; altro" name="description">
      <meta property='og:title' content='Open Graph'>
      <meta property="og:image" content="https://cdn.example/x.png">
    </head>`;
    expect(parseMeta(html)).toEqual({
      title: 'Open Graph',
      description: 'Descrizione & altro',
      siteName: null,
      image: 'https://cdn.example/x.png',
    });
    expect(parseMeta('<title>Solo &#x27;titolo&#39;</title>').title).toBe("Solo 'titolo'");
    expect(parseMeta('<p>niente</p>')).toEqual({
      title: null,
      description: null,
      siteName: null,
      image: null,
    });
  });

  it('decodes entities', () => {
    expect(decodeEntities('a &lt;b&gt; &quot;c&quot; &#8364;')).toBe('a <b> "c" €');
  });
});
