import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {runInNewContext} from 'node:vm';
import {execFileSync} from 'node:child_process';
import {test} from 'node:test';
import {createServer} from 'vite';
import React from 'react';
import {renderToString} from 'react-dom/server';
import {pages, retiredPages} from '../src/page-config.ts';
import {createSiteConfig, pageFromPath, submitInquiry} from '../src/site.ts';

const root = path.resolve(import.meta.dirname, '..');

test('a shared team profile edit reaches both pages, Vite and published HTML without a content override', {timeout:120000}, async () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'intelispaces-content-'));
  const originalConfig = globalThis.__INTELISPACES__;
  let server;
  try {
    for (const file of ['src','scripts/build-site.mjs','scripts/site-seo.mjs','scripts/site.htaccess','index.html','vite.config.ts','package.json']) {
      fs.mkdirSync(path.dirname(path.join(fixture,file)), {recursive:true});
      fs.cpSync(path.join(root,file), path.join(fixture,file), {recursive:true});
    }
    fs.symlinkSync(fs.realpathSync(path.join(root,'node_modules')), path.join(fixture,'node_modules'), process.platform==='win32'?'junction':'dir');
    const component = path.join(fixture,'src/components/TeamProfiles.tsx');
    const before = fs.readFileSync(component,'utf8');
    const marker = 'Opis zmieniony bezpośrednio w komponencie: <test> & KNX';
    const edited = before.replace(/role: '[^']+'/, `role: ${JSON.stringify(marker)}`);
    assert.notEqual(edited,before,'The test must edit a real visible field');
    fs.writeFileSync(component,edited);
    fs.mkdirSync(path.join(fixture,'content'));
    fs.writeFileSync(path.join(fixture,'content/site.json'),JSON.stringify({obsolete:'STARY TEKST Z EKSPORTU'}));

    server = await createServer({root:fixture, logLevel:'error', server:{host:'127.0.0.1',port:0}});
    await server.listen();
    const {default:App} = await server.ssrLoadModule('/src/App.tsx');
    const {PrivacyModal} = await server.ssrLoadModule('/src/components/PrivacyModal.tsx');
    const email = 'automatyka@delitech.pl';
    for (const defaultTab of ['privacy', 'rodo']) {
      const modal = renderToString(React.createElement(PrivacyModal, {isOpen: true, defaultTab, onClose() {}}));
      assert.ok(modal.includes('href="mailto:' + email + '">' + email + '</a>'), defaultTab);
    }
    const escaped = 'Opis zmieniony bezpośrednio w komponencie: &lt;test&gt; &amp; KNX';
    for (const page of ['about', 'team']) {
      globalThis.__INTELISPACES__ = {...createSiteConfig(page,'/',true),values:{'teampage.1923d56770':'STARY TEKST Z EKSPORTU'}};
      const devHtml = renderToString(React.createElement(App));
      const profiles = [...devHtml.matchAll(/<address class="team-profile__contact">([\s\S]*?)<\/address>/g)];
      assert.equal(profiles.length, 3);
      for (const [, profile] of profiles) {
        assert.ok(profile.includes('href="mailto:' + email + '"') && profile.includes(email + '</a>'), page);
      }
      assert.ok(devHtml.includes(escaped), page + ' must show the edited profile');
      assert.ok(!devHtml.includes('STARY TEKST Z EKSPORTU'));
    }
    await server.close(); server = undefined;

    for (const preview of [false,true]) {
      const base = preview?'/delitech-darek/Darka/':'/';
      execFileSync(process.execPath,['scripts/build-site.mjs',...(preview?['--preview']:[])],{
        cwd:fixture,env:{...process.env,SITE_BASE:base},stdio:'pipe',timeout:45000,
      });
      const planner = path.join(fixture,'dist','projektant-knx');
      if (preview) {
        assert.deepEqual(fs.readdirSync(planner), ['index.html'], 'Pages must not publish any editor assets');
        const redirect = fs.readFileSync(path.join(planner,'index.html'),'utf8');
        assert.ok(redirect.includes('http-equiv="refresh" content="0;url=https://knx-staging.intelispaces.pl/editor"'));
        assert.ok(redirect.includes('href="https://knx-staging.intelispaces.pl/editor"'));
        assert.doesNotMatch(redirect, /<(?:script|form)\b/i);
      } else {
        assert.ok(!fs.existsSync(planner), 'CF handles the legacy URL on the server');
      }
      const sitemap = fs.readFileSync(path.join(fixture,'dist/sitemap.xml'),'utf8');
      for (const [id,page] of Object.entries(pages)) {
        const html = fs.readFileSync(path.join(fixture,'dist',page.path,'index.html'),'utf8');
        if (retiredPages[id]) {
          assert.ok(!sitemap.includes(`<loc>https://automatyka.delitech.pl${page.path}</loc>`));
          assert.match(html, /name="robots" content="noindex"/);
          assert.ok(!html.includes('id="root"'), 'A retired category must not publish its content');
          continue;
        }
        for (const [, href] of html.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
          if (href.startsWith(base)) assert.doesNotMatch(href.slice(base.length), /^(?:homes|offices)(?:\/|#|$)/);
        }
        assert.ok(html.includes(`<title>${page.title}</title>`));
        const canonical = 'https://automatyka.delitech.pl' + page.path;
        assert.ok(html.includes(`rel="canonical" href="${canonical}"`));
        assert.ok(html.includes(`property="og:url" content="${canonical}"`));
        assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1, page.path);
        const entity = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
        assert.ok(entity['@graph'].some(item => item.url === canonical));
        if (page.previousPath) {
          assert.ok(!sitemap.includes(`<loc>https://automatyka.delitech.pl${page.previousPath}</loc>`));
          const redirect = fs.readFileSync(path.join(fixture,'dist',page.previousPath,'index.html'),'utf8');
          let destination;
          runInNewContext(redirect.match(/<script>(.*?)<\/script>/s)[1],
            {location:{search:'?from=menu', hash:'#etapy', replace(url) { destination=url; }}});
          assert.equal(destination, base+page.path.slice(1)+'?from=menu#etapy');
        }
        assert.ok(!html.includes('/wp-content/') && !html.includes('STARY TEKST Z EKSPORTU'));
        const config = JSON.parse(html.match(/globalThis\.__INTELISPACES__=(.*?);<\/script>/)[1]);
        assert.equal(config.preview,preview);
        assert.equal(config.endpoint,preview?undefined:'https://knx.delitech.pl/api/inquiries');
        assert.ok(!Object.hasOwn(config,'values'));
        assert.equal(config.urls.team,base+'zespol/');
        assert.ok(html.includes('href="'+config.urls.architects+'#wniosek"'));
        const knx = preview ? 'https://knx-staging.intelispaces.pl' : 'https://knx.delitech.pl';
        for (const slug of ['regulamin', 'polityka-prywatnosci']) {
          const count = html.split('href="' + knx + '/' + slug + '"').length - 1;
          assert.ok(count >= (id === 'architects' ? 2 : 1), id + ' - ' + slug);
        }
        assert.ok(html.includes('Pracowni KNX'));
        assert.doesNotMatch(html, /Projektant(a|cie)? KNX|Konfigurator(a|ze)? KNX/i);
        if (id === 'architects') {
          assert.ok(html.includes('id="wniosek"'));
          assert.ok(html.includes('Umów prezentację'));
          assert.ok(html.includes('Wyślij wniosek'));
          for (const field of ['name', 'nip', 'description', 'phone', 'email', 'consent']) {
            assert.ok(html.includes('id="access-'+field+'"'), field);
          }
        }
        assert.equal(config.plannerUrl,preview?'https://knx-staging.intelispaces.pl/editor':'https://knx.delitech.pl/');
      }
      for (const [route, hash, target] of [
        ['homes','','co-moze-twoj-dom/#sceny'], ['homes','#rytm-dnia','co-moze-twoj-dom/#sceny'],
        ['homes','#etapy','co-moze-twoj-dom/#etapy'], ['homes','#koszt','pytania-o-knx/#koszt'],
        ['offices','#smart-workspace','kontakt/'], ['offices/proav','','kontakt/'],
      ]) {
        const html = fs.readFileSync(path.join(fixture,'dist',route,'index.html'),'utf8');
        const script = html.match(/<script>(.*?)<\/script>/s)[1];
        let destination;
        runInNewContext(script, {location:{hash, replace(url) { destination = url; }}});
        assert.equal(destination, base + target);
        const [nextPage, anchor] = target.split('#');
        const next = fs.readFileSync(path.join(fixture,'dist',nextPage,'index.html'),'utf8');
        if (anchor) assert.ok(next.includes(`id="${anchor}"`), 'Missing destination: '+target);
      }
      for (const page of ['o-nas', 'zespol']) {
        assert.ok(fs.readFileSync(path.join(fixture,'dist',page,'index.html'),'utf8').includes(escaped));
      }
    }
  } finally {
    await server?.close();
    if (originalConfig===undefined) delete globalThis.__INTELISPACES__;
    else globalThis.__INTELISPACES__=originalConfig;
    assert.ok(path.resolve(fixture).startsWith(path.resolve(os.tmpdir())+path.sep+'intelispaces-content-'));
    fs.rmSync(fixture,{recursive:true,force:true});
  }
});

test('deep links select the same page locally and under a branch prefix; previews cannot send inquiries', async () => {
  for (const base of ['/','/delitech-darek/Janka/','/delitech-darek/Darka/']) {
    for (const [key,page] of Object.entries(pages)) {
      assert.equal(pageFromPath(base+page.path.slice(1),base),key);
    }
  }
  const originalConfig=globalThis.__INTELISPACES__;
  try {
    globalThis.__INTELISPACES__=createSiteConfig('contact','/',true);
    await assert.rejects(submitInquiry({}),/To podgląd strony/);
  } finally {
    if(originalConfig===undefined) delete globalThis.__INTELISPACES__;
    else globalThis.__INTELISPACES__=originalConfig;
  }
});
